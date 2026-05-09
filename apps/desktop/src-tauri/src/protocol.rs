use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const MAX_MESSAGE_LENGTH: usize = 500;
pub const MAX_METADATA_BYTES: usize = 8 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AgentEventEnvelope {
    pub version: String,
    pub source: String,
    pub event: String,
    pub session_id: Option<String>,
    pub task_id: Option<String>,
    pub stage: Option<String>,
    pub message: Option<String>,
    pub mood: Option<String>,
    pub progress: Option<f64>,
    pub requires_user: Option<bool>,
    pub priority: Option<String>,
    pub timestamp: Option<String>,
    pub metadata: Option<Value>,
}

#[derive(Debug, Clone, Serialize)]
pub struct EventSuccessResponse {
    pub success: bool,
    pub state: String,
    pub animation: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ErrorResponse {
    pub success: bool,
    pub error: ErrorBody,
}

#[derive(Debug, Clone, Serialize)]
pub struct ErrorBody {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone)]
pub struct ValidationError {
    pub code: String,
    pub message: String,
}

pub fn validate_event(event: AgentEventEnvelope) -> Result<AgentEventEnvelope, ValidationError> {
    if event.version != "1.0" {
        return Err(validation_error("unsupported version"));
    }

    if event.source.trim().is_empty() {
        return Err(validation_error("source must be a non-empty string"));
    }

    if !matches!(
        event.event.as_str(),
        "idle"
            | "task_started"
            | "task_progress"
            | "waiting_user"
            | "task_finished"
            | "success"
            | "error"
            | "heartbeat"
    ) {
        return Err(validation_error(
            "event must be one of: idle, task_started, task_progress, waiting_user, task_finished, success, error, heartbeat",
        ));
    }

    if let Some(progress) = event.progress {
        if !(0.0..=1.0).contains(&progress) {
            return Err(validation_error("progress must be between 0 and 1"));
        }
    }

    if let Some(message) = &event.message {
        if message.chars().count() > MAX_MESSAGE_LENGTH {
            return Err(validation_error("message must be at most 500 characters"));
        }
    }

    if let Some(metadata) = &event.metadata {
        let bytes = serde_json::to_vec(metadata).map_err(|_| validation_error("metadata must be valid JSON"))?;
        if bytes.len() > MAX_METADATA_BYTES {
            return Err(validation_error("metadata must be at most 8192 bytes"));
        }
    }

    Ok(event)
}

fn validation_error(message: &str) -> ValidationError {
    ValidationError {
        code: "invalid_event".to_string(),
        message: message.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::{validate_event, AgentEventEnvelope};

    fn event() -> AgentEventEnvelope {
        AgentEventEnvelope {
            version: "1.0".into(),
            source: "demo".into(),
            event: "task_progress".into(),
            session_id: None,
            task_id: None,
            stage: Some("coding".into()),
            message: Some("working".into()),
            mood: None,
            progress: Some(0.5),
            requires_user: Some(false),
            priority: None,
            timestamp: None,
            metadata: None,
        }
    }

    #[test]
    fn validates_supported_event() {
        assert!(validate_event(event()).is_ok());
    }

    #[test]
    fn rejects_unknown_event() {
        let mut payload = event();
        payload.event = "wat".into();

        assert!(validate_event(payload).is_err());
    }
}
