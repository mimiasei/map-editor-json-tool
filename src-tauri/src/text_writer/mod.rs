//! Text writer: turns structured story-text requests into dialog text through an
//! online text service, using the user's own key.
//!
//! Design rules (see plans/ in the repo):
//! * The frontend only ever sends structured data (enums, short names). The
//!   prompts live in `prompt.rs` and never reach the UI.
//! * Everything the service returns is validated (`validate.rs`) before it is
//!   handed back; anything that does not fit the expected shape is rejected.
//! * `plan_map` logs the description and the raw reply (not the key) for tuning the prompts.
//! * The key lives in the OS credential store (`keystore.rs`) and is only read
//!   here, in Rust. It is never returned to the webview or logged.
//! * Nothing is retried automatically, with one exception: an idea whose outline
//!   fails the consistency check gets a single second request that names the
//!   problem (`import_story`). Network and key errors are never retried.

mod error;
mod import;
mod keystore;
mod plan;
mod prompt;
mod provider;
mod types;
mod validate;

pub use error::WriterError;
pub use import::StoryDraft;
pub use plan::ZonePlanDraft;
pub use provider::{set_level, ModelLevel, Provider, Status};
pub use types::{GeneratedText, Picture, TextRequest};

use std::time::Duration;

/// Requests per call to the service; keeps a long story from one huge prompt.
const BATCH_SIZE: usize = 10;
/// A tiny test request should answer in a few seconds.
const TEST_TIMEOUT: Duration = Duration::from_secs(15);
/// A plan or story from a larger model that thinks first can take over a minute.
const WRITE_TIMEOUT: Duration = Duration::from_secs(120);

fn client(timeout: Duration) -> Result<reqwest::Client, WriterError> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(timeout)
        .build()
        .map_err(|e| {
            log::warn!("text writer: could not set up the HTTP client: {e:?}");
            WriterError::Network(format!("Could not set up the connection: {e}"))
        })
}

/// One validated round trip: build the prompt, call the service once, validate
/// the reply. An unusable reply is reported, not silently asked for again.
async fn complete_validated<T>(
    provider: Provider,
    key: &str,
    system: &str,
    user: &str,
    timeout: Duration,
    status: Status<'_>,
    check: impl Fn(&str) -> Result<T, String>,
) -> Result<T, WriterError> {
    let client = client(timeout)?;
    let raw = provider.complete(&client, key, system, user, status).await?;
    check(&raw).map_err(|reason| {
        log::info!("text writer: reply rejected ({reason})");
        WriterError::invalid(format!("The text service's reply could not be used ({reason}). Try again."))
    })
}

async fn generate_with(
    provider: Provider,
    requests: Vec<TextRequest>,
    timeout: Duration,
    status: Status<'_>,
) -> Result<Vec<GeneratedText>, WriterError> {
    let key = keystore::get(provider)?;
    for r in &requests {
        r.check()?;
    }
    let mut out = Vec::with_capacity(requests.len());
    for batch in requests.chunks(BATCH_SIZE) {
        let system = prompt::system_for_texts();
        let user = prompt::user_for_texts(batch);
        let texts = complete_validated(provider, &key, &system, &user, timeout, status, |raw| {
            validate::validate_texts(batch, raw)
        })
        .await?;
        out.extend(texts);
    }
    Ok(out)
}

pub async fn generate(
    provider: Provider,
    requests: Vec<TextRequest>,
    status: Status<'_>,
) -> Result<Vec<GeneratedText>, WriterError> {
    generate_with(provider, requests, WRITE_TIMEOUT, status).await
}

pub async fn import_story(
    provider: Provider,
    text: &str,
    lang: &str,
    status: Status<'_>,
) -> Result<StoryDraft, WriterError> {
    let key = keystore::get(provider)?;
    let text = import::prepare_input(text)?;
    types::check_lang(lang)?;
    let system = prompt::system_for_import();
    let user = prompt::user_for_import(&text, lang);
    let client = client(WRITE_TIMEOUT)?;
    let raw = provider.complete(&client, &key, &system, &user, status).await?;
    let reason = match import::parse_and_validate(&raw) {
        Ok(draft) => return Ok(draft),
        Err(reason) => reason,
    };
    // One more request, at most: the outline is a strict structure and a model often gets one reference
    // wrong. The reason is our own validation text; sanitized because it can quote model-chosen ids.
    log::info!("text writer: outline rejected ({reason}), asking once more");
    let retry_user = prompt::user_for_import_retry(&user, &reason);
    let raw = provider.complete(&client, &key, &system, &retry_user, status).await?;
    import::parse_and_validate(&raw).map_err(|reason| {
        log::info!("text writer: outline rejected again ({reason})");
        WriterError::invalid(format!("The text service's reply could not be used ({reason}). Try again."))
    })
}

/// The player's description of a map in, a validated zone plan out. Same single-retry rule as `import_story`.
pub async fn plan_map(provider: Provider, text: &str, picture: Option<Picture>, status: Status<'_>) -> Result<ZonePlanDraft, WriterError> {
    let key = keystore::get(provider)?;
    let text = plan::prepare_prompt(text)?;
    if let Some(p) = &picture {
        p.check()?;
    }
    let system = prompt::system_for_plan();
    let user = prompt::user_for_plan(&text, picture.is_some());
    // The raw reply is logged (never the key) so the instructions in prompt.rs can be tuned from what the service really returns.
    log::info!("text writer: plan request, description ({} chars): {text}", text.chars().count());
    plan_round(provider, &key, &system, &user, picture.as_ref(), status).await
}

/// The plan as it stands plus a wish for changing it, in; the whole updated plan out. The description is sent again so names keep its language.
pub async fn refine_plan(
    provider: Provider,
    description: &str,
    plan_json: &str,
    change: &str,
    status: Status<'_>,
) -> Result<ZonePlanDraft, WriterError> {
    let key = keystore::get(provider)?;
    let description = plan::prepare_prompt(description)?;
    let plan_json = plan::prepare_plan_json(plan_json)?;
    let change = plan::prepare_change(change)?;
    let system = prompt::system_for_plan_refine(&plan_json, &change);
    let user = prompt::user_for_plan_refine(&description, &plan_json, &change);
    log::info!("text writer: plan change request: {change}");
    plan_round(provider, &key, &system, &user, None, status).await
}

/// One request and, when the reply does not validate, one more that names the problem.
async fn plan_round(provider: Provider, key: &str, system: &str, user: &str, picture: Option<&Picture>, status: Status<'_>) -> Result<ZonePlanDraft, WriterError> {
    let client = client(WRITE_TIMEOUT)?;
    let raw = provider.complete_with_picture(&client, key, system, user, picture, status).await?;
    log::info!("text writer: plan reply (raw): {raw}");
    let reason = match plan::parse_and_validate(&raw) {
        Ok(plan) => {
            log_plan("accepted", &plan);
            return Ok(plan);
        }
        Err(reason) => reason,
    };
    log::info!("text writer: plan rejected ({reason}), asking once more");
    let retry_user = prompt::user_for_import_retry(user, &reason);
    let raw = provider.complete_with_picture(&client, key, system, &retry_user, picture, status).await?;
    log::info!("text writer: plan reply to the retry (raw): {raw}");
    plan::parse_and_validate(&raw)
        .map(|plan| {
            log_plan("accepted after one retry", &plan);
            plan
        })
        .map_err(|reason| {
            log::info!("text writer: plan rejected again ({reason})");
            WriterError::invalid(format!("The text service's reply could not be used ({reason}). Try again."))
        })
}

/// What TSE kept of the reply after validation: the interpretation of the description, as the generator will see it.
fn log_plan(how: &str, plan: &ZonePlanDraft) {
    match serde_json::to_string(plan) {
        Ok(json) => log::info!("text writer: plan {how}, as TSE reads it: {json}"),
        Err(e) => log::info!("text writer: plan {how} (could not print it: {e})"),
    }
}

pub fn set_key(provider: Provider, key: &str) -> Result<(), WriterError> {
    let key = key.trim();
    if key.len() < 8 || key.len() > 400 || key.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(WriterError::invalid("That does not look like a valid key.".into()));
    }
    keystore::set(provider, key)
}

pub fn has_key(provider: Provider) -> bool {
    keystore::get(provider).is_ok()
}

pub fn clear_key(provider: Provider) -> Result<(), WriterError> {
    keystore::clear(provider)
}

/// Looks up which model will be used (a list call, no generation quota) and
/// returns its name. Run at startup and by the settings dialog.
pub async fn check(provider: Provider, status: Status<'_>) -> Result<String, WriterError> {
    let key = keystore::get(provider)?;
    let client = client(TEST_TIMEOUT)?;
    status("Looking up the available models…");
    provider.refresh_model(&client, &key, None).await
}

/// A tiny real request, to check the key and the connection work. Returns the
/// model that answered.
pub async fn test(provider: Provider, status: Status<'_>) -> Result<String, WriterError> {
    generate_with(provider, vec![TextRequest::sample()], TEST_TIMEOUT, status).await?;
    Ok(provider::chosen_model(provider).unwrap_or_default())
}
