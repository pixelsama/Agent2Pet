use std::sync::Arc;

use axum::{
    body::{to_bytes, Body},
    extract::State,
    http::{header::AUTHORIZATION, HeaderMap, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use log::{error, info, warn};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::{net::TcpListener, sync::Mutex};

use crate::{
    config::AppConfig,
    protocol::{
        validate_event, AgentEventEnvelope, ErrorBody, ErrorResponse, EventSuccessResponse,
        ValidationError,
    },
    state::{resolve_event_state, RuntimeState},
};

#[derive(Clone)]
pub struct ServerContext {
    pub app: AppHandle,
    pub config: AppConfig,
    pub runtime_state: Arc<Mutex<RuntimeState>>,
}

#[derive(Clone, Serialize)]
struct FrontendEventPayload {
    version: String,
    source: String,
    event: String,
    session_id: Option<String>,
    task_id: Option<String>,
    stage: Option<String>,
    message: Option<String>,
    mood: Option<String>,
    progress: Option<f64>,
    requires_user: Option<bool>,
    priority: Option<String>,
    timestamp: Option<String>,
    metadata: Option<serde_json::Value>,
}

pub fn spawn_event_server(app: AppHandle, config: AppConfig) {
    let runtime_state = Arc::new(Mutex::new(RuntimeState::default()));
    let context = ServerContext {
        app,
        config: config.clone(),
        runtime_state,
    };

    tauri::async_runtime::spawn(async move {
        let address = config.bind_addr();
        let listener = match TcpListener::bind(&address).await {
            Ok(listener) => listener,
            Err(error) => {
                error!("failed to bind event server on {}: {}", address, error);
                return;
            }
        };

        let app = Router::new()
            .route("/event", post(handle_event))
            .route_layer(middleware::from_fn(limit_request_body))
            .with_state(context);

        info!("event server listening on http://{}", address);

        if let Err(error) = axum::serve(listener, app).await {
            error!("event server terminated: {}", error);
        }
    });
}

async fn handle_event(
    State(context): State<ServerContext>,
    headers: HeaderMap,
    body: String,
) -> impl IntoResponse {
    if let Some(expected_token) = &context.config.auth_token {
        let received = headers
            .get(AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default();

        if received != format!("Bearer {}", expected_token) {
            return error_response(StatusCode::UNAUTHORIZED, "unauthorized", "missing or invalid bearer token");
        }
    }

    let parsed: AgentEventEnvelope = match serde_json::from_str(&body) {
        Ok(payload) => payload,
        Err(error) => {
            warn!("invalid event json: {}", error);
            return error_response(StatusCode::BAD_REQUEST, "invalid_json", "request body must be valid JSON");
        }
    };

    let event = match validate_event(parsed) {
        Ok(event) => event,
        Err(error) => {
            warn!("invalid event payload: {}", error.message);
            return validation_error_response(StatusCode::BAD_REQUEST, error);
        }
    };

    let resolved = {
        let mut state = context.runtime_state.lock().await;
        let resolved = resolve_event_state(state.current, &event);
        state.current = match resolved.state.as_str() {
            "idle" => crate::state::PetInternalState::Idle,
            "thinking" => crate::state::PetInternalState::Thinking,
            "working" => crate::state::PetInternalState::Working,
            "waiting_user" => crate::state::PetInternalState::WaitingUser,
            "success" => crate::state::PetInternalState::Success,
            "error" => crate::state::PetInternalState::Error,
            _ => crate::state::PetInternalState::Offline,
        };
        resolved
    };

    if let Err(error) = context.app.emit(
        "agent-event",
        FrontendEventPayload {
            version: event.version.clone(),
            source: event.source.clone(),
            event: event.event.clone(),
            session_id: event.session_id.clone(),
            task_id: event.task_id.clone(),
            stage: event.stage.clone(),
            message: event.message.clone(),
            mood: event.mood.clone(),
            progress: event.progress,
            requires_user: event.requires_user,
            priority: event.priority.clone(),
            timestamp: event.timestamp.clone(),
            metadata: event.metadata.clone(),
        },
    ) {
        warn!("failed to emit event to frontend: {}", error);
    }

    (
        StatusCode::OK,
        Json(EventSuccessResponse {
            success: true,
            state: resolved.state,
            animation: resolved.animation,
        }),
    )
        .into_response()
}

async fn limit_request_body(request: Request<Body>, next: Next) -> Response {
    const MAX_BODY_BYTES: usize = 32 * 1024;

    let (parts, body) = request.into_parts();
    let body_bytes = match to_bytes(body, MAX_BODY_BYTES).await {
        Ok(bytes) => bytes,
        Err(_) => {
            return error_response(
                StatusCode::PAYLOAD_TOO_LARGE,
                "payload_too_large",
                "request body must be at most 32768 bytes",
            )
            .into_response();
        }
    };

    next.run(Request::from_parts(parts, Body::from(body_bytes))).await
}

fn validation_error_response(status: StatusCode, error: ValidationError) -> Response {
    (
        status,
        Json(ErrorResponse {
            success: false,
            error: ErrorBody {
                code: error.code,
                message: error.message,
            },
        }),
    )
        .into_response()
}

fn error_response(status: StatusCode, code: &str, message: &str) -> Response {
    (
        status,
        Json(ErrorResponse {
            success: false,
            error: ErrorBody {
                code: code.to_string(),
                message: message.to_string(),
            },
        }),
    )
        .into_response()
}
