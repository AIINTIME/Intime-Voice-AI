from app.models.tenant import Tenant
from app.models.access import Page, ResourceAssignment, SubPage, TenantPageAccess, UserPageAccess
from app.models.contact import Contact, ContactAuditLog
from app.models.agent import Agent
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.models.tool import Tool
from app.models.knowledge import KnowledgeBase, KnowledgeDocument, AgentKnowledgeBase, StructuredKnowledgeRecord
from app.models.call import Call
from app.models.call_usage import CallUsage, CallUsageItem
from app.models.scheduled_call import ScheduledCall
from app.models.agent_version import AgentVersion
from app.models.playground_session import PlaygroundSession
from app.models.regression import RegressionRun, RegressionRunResult, RegressionScenario
from app.models.evaluator import Evaluator
from app.models.integration import Integration
from app.models.integration_delivery import IntegrationDelivery
from app.models.tenant_storage import TenantStorageConsent, TenantStorageSettings
from app.models.do_not_call import DoNotCallNumber
from app.models.recycle_bin import RecycleBinSettings
from app.models.dynamics_lexicon import DynamicsLexicon
from app.models.lead import Lead, LeadActivity
from app.models.api_key import ApiAuditLog, ApiKey
from app.models.app_audit_log import AppAuditLog
from app.models.api_idempotency import ApiIdempotencyKey
from app.models.developer_setting import DeveloperSetting
from app.models.mcp_connection import McpConnection
from app.models.campaign import Campaign, CampaignContact
from app.models.user import AuthIdentity, Consent, RefreshToken, User
from app.models.support_ticket import SupportTicket, SupportTicketAttachment, SupportTicketComment, SupportTicketEvent

from app import tenant_guard  # noqa: E402,F401  (registers the tenant safety net on SQLAlchemy sessions)

__all__ = [
    "Tenant",
    "Page",
    "SubPage",
    "UserPageAccess",
    "TenantPageAccess",
    "ResourceAssignment",
    "AgentRoutingRule",
    "PhoneNumber",
    "Tool",
    "AuthIdentity",
    "RefreshToken",
    "User",
    "Consent",
    "Campaign",
    "CampaignContact",
    "SupportTicket",
    "SupportTicketAttachment",
    "SupportTicketComment",
    "SupportTicketEvent",
    "McpConnection",
    "ApiAuditLog",
    "ApiKey",
    "ApiIdempotencyKey",
    "DeveloperSetting",
    "Contact",
    "ContactAuditLog",
    "Agent",
    "KnowledgeBase",
    "KnowledgeDocument",
    "StructuredKnowledgeRecord",
    "AgentKnowledgeBase",
    "Call",
    "CallUsage",
    "CallUsageItem",
    "ScheduledCall",
    "AgentVersion",
    "PlaygroundSession",
    "RegressionScenario",
    "RegressionRun",
    "RegressionRunResult",
    "Evaluator",
    "Integration",
    "IntegrationDelivery",
    "TenantStorageSettings",
    "TenantStorageConsent",
    "DoNotCallNumber",
    "RecycleBinSettings",
    "DynamicsLexicon",
    "Lead",
    "LeadActivity",
]
