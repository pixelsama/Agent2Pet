use serde::Serialize;

use crate::protocol::AgentEventEnvelope;

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PetInternalState {
    Idle,
    Thinking,
    Working,
    WaitingUser,
    Success,
    Error,
    Offline,
}

impl PetInternalState {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Thinking => "thinking",
            Self::Working => "working",
            Self::WaitingUser => "waiting_user",
            Self::Success => "success",
            Self::Error => "error",
            Self::Offline => "offline",
        }
    }
}

#[derive(Debug, Clone)]
pub struct RuntimeState {
    pub current: PetInternalState,
}

impl Default for RuntimeState {
    fn default() -> Self {
        Self {
            current: PetInternalState::Idle,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ResolvedEventState {
    pub state: String,
    pub animation: String,
}

pub fn resolve_event_state(
    current: PetInternalState,
    event: &AgentEventEnvelope,
) -> ResolvedEventState {
    let state = match event.event.as_str() {
        "idle" => PetInternalState::Idle,
        "task_started" => PetInternalState::Thinking,
        "task_progress" if event.requires_user.unwrap_or(false) => PetInternalState::WaitingUser,
        "task_progress" => match event.stage.as_deref() {
            Some("planning" | "thinking" | "searching" | "reading" | "reviewing") => {
                PetInternalState::Thinking
            }
            Some("coding" | "writing" | "testing" | "building") => PetInternalState::Working,
            _ => PetInternalState::Working,
        },
        "waiting_user" => PetInternalState::WaitingUser,
        "task_finished" | "success" => PetInternalState::Success,
        "error" => PetInternalState::Error,
        "heartbeat" => current,
        _ => PetInternalState::Working,
    };

    ResolvedEventState {
        state: state.as_str().to_string(),
        animation: map_animation(state).to_string(),
    }
}

pub fn map_animation(state: PetInternalState) -> &'static str {
    match state {
        PetInternalState::Idle => "idle",
        PetInternalState::Thinking => "review",
        PetInternalState::Working => "running",
        PetInternalState::WaitingUser => "waiting",
        PetInternalState::Success => "jumping",
        PetInternalState::Error => "failed",
        PetInternalState::Offline => "idle",
    }
}

#[cfg(test)]
mod tests {
    use super::{resolve_event_state, PetInternalState};
    use crate::protocol::AgentEventEnvelope;

    fn event(kind: &str, stage: Option<&str>) -> AgentEventEnvelope {
        AgentEventEnvelope {
            version: "1.0".into(),
            source: "demo".into(),
            event: kind.into(),
            session_id: None,
            task_id: None,
            stage: stage.map(|value| value.into()),
            message: None,
            mood: None,
            progress: None,
            requires_user: Some(false),
            priority: None,
            timestamp: None,
            metadata: None,
        }
    }

    #[test]
    fn maps_coding_to_running() {
        let resolved = resolve_event_state(PetInternalState::Idle, &event("task_progress", Some("coding")));
        assert_eq!(resolved.state, "working");
        assert_eq!(resolved.animation, "running");
    }

    #[test]
    fn keeps_heartbeat_state() {
        let resolved = resolve_event_state(PetInternalState::Working, &event("heartbeat", None));
        assert_eq!(resolved.state, "working");
    }
}
