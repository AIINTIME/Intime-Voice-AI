from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

from app.config import settings
from app.database import Base
from app import models  # noqa: F401  (ensures all models are registered on Base.metadata)

config = context.config
config.set_main_option("sqlalchemy.url", settings.database_url)

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

# Tables written by other services on this database: never modelled here, never dropped by autogenerate.
EXTERNAL_TABLE_PREFIXES = ("hh_", "sa_")


def include_object(obj, name, type_, reflected, compare_to):
    """Keep `alembic revision --autogenerate` away from tables this app does not own. The hh_* tables (lead and
    demo funnel) are written by a separate service and have no model here, so without this filter autogenerate
    would propose dropping them. The same goes for the sa_* tables (Super Admin sessions and support tickets): they are
    owned by the Super Admin backend, whose two migrations (b5e2a8c1d647, b6f3a9d2e758) are kept here, unchanged, only so
    the one shared alembic_version chain stays linear."""
    if type_ == "table" and reflected and name.startswith(EXTERNAL_TABLE_PREFIXES):
        return False
    return True


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, include_object=include_object)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
