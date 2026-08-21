"""agents: builder tab fields (voice advanced config, transfers, tools, analytics)

Adds the configuration surfaced by the reworked Agent Studio builder tabs. Every column is
NOT NULL with a server_default so existing agent rows migrate without a backfill pass, and the
defaults reproduce today's behavior (analytics off, outbound window unrestricted, no transfers).

Revision ID: e4a7c1b8f206
Revises: d2e5f7a8b9c0
Create Date: 2026-08-21 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4a7c1b8f206'
down_revision: Union[str, None] = 'd2e5f7a8b9c0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Voice & Models — LLM advanced configuration
    op.add_column('agents', sa.Column('llm_thinking_enabled', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('llm_thinking_level', sa.String(), server_default='low', nullable=False))
    op.add_column('agents', sa.Column('llm_fallback_temperature', sa.Float(), server_default='0.5', nullable=False))
    op.add_column('agents', sa.Column('llm_fallback_max_tokens', sa.Integer(), server_default='2048', nullable=False))
    op.add_column('agents', sa.Column('llm_fallback_reasoning_effort', sa.String(), server_default='low', nullable=False))

    # Voice & Models — STT advanced configuration
    op.add_column('agents', sa.Column('stt_language_hints', sa.ARRAY(sa.String()), server_default='{}', nullable=False))
    op.add_column('agents', sa.Column('stt_strict_language_hints', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('stt_fallback_language', sa.String(), server_default='unknown', nullable=False))
    op.add_column('agents', sa.Column('stt_fallback_mode', sa.String(), server_default='transcribe', nullable=False))
    op.add_column('agents', sa.Column('stt_fallback_prompt', sa.String(), nullable=True))

    # Voice & Models — TTS advanced configuration
    op.add_column('agents', sa.Column('tts_speaking_rate', sa.Float(), server_default='1.0', nullable=False))
    op.add_column('agents', sa.Column('tts_temperature', sa.Float(), server_default='1.0', nullable=False))
    op.add_column('agents', sa.Column('tts_fallback_language', sa.String(), nullable=True))
    op.add_column('agents', sa.Column('tts_emotions', sa.ARRAY(sa.String()), server_default='{}', nullable=False))

    # Advanced Settings — turn detection, interruption handling, noise cancellation
    op.add_column('agents', sa.Column('turn_detection_model', sa.String(), server_default='multilingual_vad', nullable=False))
    op.add_column('agents', sa.Column('adaptive_interruption', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('interruption_min_duration_sec', sa.Float(), server_default='1.0', nullable=False))
    op.add_column('agents', sa.Column('interruption_min_words', sa.Integer(), server_default='3', nullable=False))
    op.add_column('agents', sa.Column('noise_cancellation_type', sa.String(), server_default='none', nullable=False))
    op.add_column('agents', sa.Column('noise_cancellation_level', sa.Integer(), server_default='80', nullable=False))

    # Advanced Settings — outbound working hours
    op.add_column('agents', sa.Column('restrict_outbound_window', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('outbound_timezone', sa.String(), server_default='Asia/Kolkata', nullable=False))
    op.add_column('agents', sa.Column('outbound_hours', sa.JSON(), nullable=True))

    # Transfers
    op.add_column('agents', sa.Column('agent_transfers', sa.JSON(), nullable=True))
    op.add_column('agents', sa.Column('call_transfers', sa.JSON(), nullable=True))

    # Tools
    op.add_column('agents', sa.Column('mcp_servers', sa.JSON(), nullable=True))
    op.add_column('agents', sa.Column('kb_tools', sa.JSON(), nullable=True))

    # Background Audio
    op.add_column('agents', sa.Column('background_audio_configs', sa.JSON(), nullable=True))

    # Post-Call Analysis
    op.add_column('agents', sa.Column('analysis_system_prompt', sa.String(), nullable=True))
    op.add_column('agents', sa.Column('agent_prompt_summary', sa.String(), nullable=True))

    # Advanced Analytics
    op.add_column('agents', sa.Column('advanced_analytics_enabled', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('default_evaluator_id', sa.String(), nullable=True))
    op.add_column('agents', sa.Column('auto_evaluate_calls', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('evaluation_sample_percentage', sa.Integer(), server_default='100', nullable=False))
    op.add_column('agents', sa.Column('evaluation_min_call_duration_sec', sa.Integer(), server_default='0', nullable=False))
    op.add_column('agents', sa.Column('auto_evaluate_playground_sessions', sa.Boolean(), server_default='false', nullable=False))


def downgrade() -> None:
    for column in (
        'auto_evaluate_playground_sessions',
        'evaluation_min_call_duration_sec',
        'evaluation_sample_percentage',
        'auto_evaluate_calls',
        'default_evaluator_id',
        'advanced_analytics_enabled',
        'agent_prompt_summary',
        'analysis_system_prompt',
        'background_audio_configs',
        'kb_tools',
        'mcp_servers',
        'call_transfers',
        'agent_transfers',
        'outbound_hours',
        'outbound_timezone',
        'restrict_outbound_window',
        'noise_cancellation_level',
        'noise_cancellation_type',
        'interruption_min_words',
        'interruption_min_duration_sec',
        'adaptive_interruption',
        'turn_detection_model',
        'tts_emotions',
        'tts_fallback_language',
        'tts_temperature',
        'tts_speaking_rate',
        'stt_fallback_prompt',
        'stt_fallback_mode',
        'stt_fallback_language',
        'stt_strict_language_hints',
        'stt_language_hints',
        'llm_fallback_reasoning_effort',
        'llm_fallback_max_tokens',
        'llm_fallback_temperature',
        'llm_thinking_level',
        'llm_thinking_enabled',
    ):
        op.drop_column('agents', column)
