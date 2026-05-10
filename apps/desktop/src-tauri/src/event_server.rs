use std::sync::Arc;

use axum::{
    body::{to_bytes, Body},
    extract::{Query, State},
    http::{header::AUTHORIZATION, HeaderMap, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use log::{error, info, warn};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::{net::TcpListener, sync::Mutex};

use crate::{
    agent_registry::AgentRegistry,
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
    pub agent_registry: Arc<Mutex<AgentRegistry>>,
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

/// Payload emitted to the frontend when a new agent registration arrives.
#[derive(Clone, Serialize)]
struct AgentRegisterPayload {
    id: String,
    name: String,
    agent_type: String,
    source: String,
    permissions: Vec<String>,
    status: String,
}

pub fn spawn_event_server(app: AppHandle, config: AppConfig, agent_registry: Arc<Mutex<AgentRegistry>>) {
    let runtime_state = Arc::new(Mutex::new(RuntimeState::default()));
    let context = ServerContext {
        app,
        config: config.clone(),
        runtime_state,
        agent_registry,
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
            .route("/register", post(handle_register))
            .route("/register/status", get(handle_register_status))
            .route_layer(middleware::from_fn(limit_request_body))
            .with_state(context);

        info!("event server listening on http://{}", address);

        if let Err(error) = axum::serve(listener, app).await {
            error!("event server terminated: {}", error);
        }
    });
}

// ── /event ────────────────────────────────────────────────────────────────────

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

    // Source registration check (skipped in open mode).
    if !context.config.open_mode {
        let registry = context.agent_registry.lock().await;
        if !registry.is_source_connected(&event.source) {
            return error_response(
                StatusCode::FORBIDDEN,
                "agent_not_registered",
                "this agent source is not registered or not yet approved",
            );
        }
    }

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

// ── /register ────────────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
struct RegisterRequest {
    name: Option<String>,
    agent_type: Option<String>,
    source: String,
    permissions: Option<Vec<String>>,
}

#[derive(Serialize)]
struct RegisterResponse {
    success: bool,
    agent_id: String,
    status: String,
    message: String,
}

async fn handle_register(
    State(context): State<ServerContext>,
    body: String,
) -> impl IntoResponse {
    let req: RegisterRequest = match serde_json::from_str(&body) {
        Ok(r) => r,
        Err(error) => {
            warn!("invalid register json: {}", error);
            return error_response(StatusCode::BAD_REQUEST, "invalid_json", "request body must be valid JSON");
        }
    };

    if req.source.trim().is_empty() {
        return error_response(StatusCode::BAD_REQUEST, "invalid_source", "source must be a non-empty string");
    }

    let name = req.name.unwrap_or_else(|| req.source.clone());
    let agent_type = req.agent_type.unwrap_or_else(|| "Unknown Agent".to_string());
    let permissions = req.permissions.unwrap_or_default();

    let mut registry = context.agent_registry.lock().await;
    let registration = registry.register(
        name,
        agent_type,
        req.source.clone(),
        permissions,
    );

    let status = registration.status.to_string();
    let agent_id = registration.id.clone();
    let message = match registration.status {
        crate::agent_registry::AgentStatus::Pending => {
            "注册请求已提交，等待用户审批".to_string()
        }
        crate::agent_registry::AgentStatus::Connected => {
            "该 Agent 已注册并通过审批".to_string()
        }
        crate::agent_registry::AgentStatus::Rejected => {
            "该 Agent 已被拒绝".to_string()
        }
    };

    // Notify frontend about the new pending agent.
    if registration.status == crate::agent_registry::AgentStatus::Pending {
        // Clone the data needed before releasing the lock in the emit call.
        let payload = AgentRegisterPayload {
            id: agent_id.clone(),
            name: registry.find_by_source(&req.source).unwrap().name.clone(),
            agent_type: registry.find_by_source(&req.source).unwrap().agent_type.clone(),
            source: req.source.clone(),
            permissions: registry.find_by_source(&req.source).unwrap().permissions.clone(),
            status: status.clone(),
        };
        drop(registry);

        if let Err(err) = context.app.emit("agent-register", payload) {
            warn!("failed to emit agent-register event: {}", err);
        }
    } else {
        drop(registry);
    }

    let http_status = if status == "pending" {
        StatusCode::CREATED
    } else {
        StatusCode::OK
    };

    (
        http_status,
        Json(RegisterResponse {
            success: true,
            agent_id,
            status,
            message,
        }),
    )
        .into_response()
}

// ── /register/status ─────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct StatusQuery {
    source: String,
}

#[derive(Serialize)]
struct StatusResponse {
    success: bool,
    agent_id: String,
    status: String,
    message: String,
}

async fn handle_register_status(
    State(context): State<ServerContext>,
    Query(query): Query<StatusQuery>,
) -> impl IntoResponse {
    let registry = context.agent_registry.lock().await;
    match registry.find_by_source(&query.source) {
        Some(agent) => {
            let status = agent.status.to_string();
            let message = match agent.status {
                crate::agent_registry::AgentStatus::Pending => "等待用户审批".to_string(),
                crate::agent_registry::AgentStatus::Connected => "已通过审批".to_string(),
                crate::agent_registry::AgentStatus::Rejected => "已被拒绝".to_string(),
            };
            (
                StatusCode::OK,
                Json(StatusResponse {
                    success: true,
                    agent_id: agent.id.clone(),
                    status,
                    message,
                }),
            )
                .into_response()
        }
        None => error_response(StatusCode::NOT_FOUND, "agent_not_found", "no agent registered with this source"),
    }
}

// ── Middleware & helpers ──────────────────────────────────────────────────────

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
