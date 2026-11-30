use serde::{Deserialize, Serialize};
use specta::Type;

pub(crate) const EXIT_TRACE_ENDPOINTS: &str = include_str!("exit_trace_endpoints.txt");

pub(crate) fn known_country(code: &str) -> bool {
    code.len() == 2
        && code.bytes().all(|c| c.is_ascii_alphabetic())
        && !code.eq_ignore_ascii_case("XX")
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NodeSummary {
    pub id: String,
    pub name: String,
    pub protocol: String,
    pub region: Option<String>,
    pub country_code: Option<String>,
    pub latency: Option<u32>,
    pub exit_ip: Option<String>,
    pub status: String,
    #[serde(default)]
    pub error: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NodeSnapshot {
    pub nodes: Vec<NodeSummary>,
    pub selected_id: Option<String>,
    pub runtime: ProxyRuntime,
}

impl NodeSummary {
    pub(crate) fn validate_exit(&self) -> Result<(), &'static str> {
        if self
            .exit_ip
            .as_deref()
            .and_then(|ip| ip.parse::<std::net::IpAddr>().ok())
            .is_none()
        {
            return Err("请重新测速，确认所选节点的真实出口 IP");
        }
        if !self.country_code.as_deref().is_some_and(known_country) {
            return Err("节点的出口国家或地区待确认，请重新测速");
        }
        if self.status != "connected" {
            return Err("请重新测速，确认所选节点的出口");
        }
        Ok(())
    }
}

impl NodeSnapshot {
    pub(crate) fn selected_verified(&self) -> Result<&NodeSummary, String> {
        let node = self
            .nodes
            .iter()
            .find(|n| Some(&n.id) == self.selected_id.as_ref())
            .ok_or("请选择节点并完成出口测试")?;
        node.validate_exit()?;
        Ok(node)
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ProxyRuntime {
    pub running: Option<bool>,
    pub version: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GeneralProxy {
    pub protocol: String,
    pub server: String,
    pub port: u16,
    pub username: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ImportResult {
    pub added: u32,
    pub duplicates: u32,
}
