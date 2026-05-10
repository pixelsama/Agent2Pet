use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use log::{error, info, warn};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum AgentStatus {
    Pending,
    Connected,
    Rejected,
}

impl std::fmt::Display for AgentStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AgentStatus::Pending => write!(f, "pending"),
            AgentStatus::Connected => write!(f, "connected"),
            AgentStatus::Rejected => write!(f, "rejected"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentRegistration {
    pub id: String,
    pub name: String,
    pub agent_type: String,
    pub source: String,
    pub status: AgentStatus,
    pub permissions: Vec<String>,
    pub registered_at: String,
}

pub struct AgentRegistry {
    agents: Vec<AgentRegistration>,
    persist_path: Option<PathBuf>,
}

impl AgentRegistry {
    pub fn new(persist_path: Option<PathBuf>) -> Self {
        let mut registry = Self {
            agents: Vec::new(),
            persist_path,
        };
        registry.load();
        registry
    }

    /// Returns all agents.
    pub fn list(&self) -> &[AgentRegistration] {
        &self.agents
    }

    /// Returns an agent by source identifier.
    pub fn find_by_source(&self, source: &str) -> Option<&AgentRegistration> {
        self.agents.iter().find(|a| a.source == source)
    }

    /// Returns true if the source is currently approved (connected).
    pub fn is_source_connected(&self, source: &str) -> bool {
        self.agents
            .iter()
            .any(|a| a.source == source && a.status == AgentStatus::Connected)
    }

    /// Registers a new agent (source is used as the unique ID).
    /// If already registered returns the existing record.
    pub fn register(
        &mut self,
        name: String,
        agent_type: String,
        source: String,
        permissions: Vec<String>,
    ) -> &AgentRegistration {
        if let Some(pos) = self.agents.iter().position(|a| a.source == source) {
            return &self.agents[pos];
        }

        let registered_at = chrono::Utc::now().to_rfc3339();
        let registration = AgentRegistration {
            id: source.clone(),
            name,
            agent_type,
            source,
            status: AgentStatus::Pending,
            permissions,
            registered_at,
        };
        self.agents.push(registration);
        self.save();
        self.agents.last().unwrap()
    }

    /// Transitions a pending agent to connected.
    pub fn approve(&mut self, source: &str) -> bool {
        if let Some(agent) = self.agents.iter_mut().find(|a| a.source == source) {
            if agent.status == AgentStatus::Pending {
                agent.status = AgentStatus::Connected;
                self.save();
                return true;
            }
        }
        false
    }

    /// Transitions an agent to rejected.
    pub fn reject(&mut self, source: &str) -> bool {
        if let Some(agent) = self.agents.iter_mut().find(|a| a.source == source) {
            if agent.status != AgentStatus::Rejected {
                agent.status = AgentStatus::Rejected;
                self.save();
                return true;
            }
        }
        false
    }

    // ── Persistence ───────────────────────────────────────────────────────────

    fn load(&mut self) {
        let path = match &self.persist_path {
            Some(p) => p.clone(),
            None => return,
        };

        if !path.exists() {
            return;
        }

        match std::fs::read_to_string(&path) {
            Ok(content) => match serde_json::from_str::<Vec<AgentRegistration>>(&content) {
                Ok(agents) => {
                    info!("loaded {} agent(s) from registry file", agents.len());
                    self.agents = agents;
                }
                Err(err) => {
                    warn!("failed to parse agent registry file: {}", err);
                }
            },
            Err(err) => {
                warn!("failed to read agent registry file: {}", err);
            }
        }
    }

    fn save(&self) {
        let path = match &self.persist_path {
            Some(p) => p.clone(),
            None => return,
        };

        // Ensure parent directory exists.
        if let Some(parent) = path.parent() {
            if let Err(err) = std::fs::create_dir_all(parent) {
                error!("failed to create registry directory: {}", err);
                return;
            }
        }

        match serde_json::to_string_pretty(&self.agents) {
            Ok(json) => {
                if let Err(err) = std::fs::write(&path, json) {
                    error!("failed to write agent registry file: {}", err);
                }
            }
            Err(err) => {
                error!("failed to serialize agent registry: {}", err);
            }
        }
    }
}
