use std::env;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub event_host: String,
    pub event_port: u16,
    pub auth_token: Option<String>,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let auth_token = env::var("DESKTOP_PET_EVENT_TOKEN")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());

        Self {
            event_host: "127.0.0.1".to_string(),
            event_port: 7788,
            auth_token,
        }
    }

    pub fn bind_addr(&self) -> String {
        format!("{}:{}", self.event_host, self.event_port)
    }
}
