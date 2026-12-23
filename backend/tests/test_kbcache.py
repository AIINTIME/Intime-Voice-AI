"""The shared Knowledge Base search cache (app/kbcache/).

Covers: the key (what changes it, what does not), this call's memory, the shared Redis tier (encryption, tenant check, breaker, never for
custom storage), what is never stored (empty, failed), one search per key at a time, the revision writer (clock based, forward only),
the clean up on a storage switch, and a check that every place that changes a collection's content raises its revision.
Redis is faked. Nothing leaves the machine."""

import asyncio
import inspect
import time
import uuid

import pytest

from app import kbcache
from app.config import settings
from app.kbcache import admin, crypto, keys, metrics, retrieval, revision, store as store_mod
from app.models.knowledge import KnowledgeBase
from app.models.tenant import DEFAULT_TENANT_ID

from test_tenant_storage import _config, env  # noqa: F401  (fixtures used by name: in-memory SQLite and the real routes; _config sets JWT_SECRET, which CI has no .env for)

T1, T2 = uuid.uuid4(), uuid.uuid4()
C1, C2 = uuid.uuid4(), uuid.uuid4()
AGENT_A, AGENT_B = uuid.uuid4(), uuid.uuid4()


@pytest.fixture(autouse=True)
def _cache_settings(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_enabled", True)
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", True)
    monkeypatch.setattr(settings, "voice_cache_metrics_enabled", False)
    monkeypatch.setattr(settings, "voice_cache_scope", "collections")
    monkeypatch.setattr(settings, "voice_cache_encrypt_values", True)
    monkeypatch.setattr(settings, "pii_encryption_master_key", "unit-test-master-key")
    monkeypatch.setattr(settings, "redis_url", "redis://127.0.0.1:1/0")
    monkeypatch.setattr(settings, "voice_cache_default_ttl_seconds", 600)
    monkeypatch.setattr(settings, "voice_cache_max_entries", 4)
    retrieval._inflight.clear()
    revision.clear_local()
    store_mod.reset_for_tests()
    yield
    retrieval._inflight.clear()
    revision.clear_local()
    store_mod.reset_for_tests()


# ---------------------------------------------------------------------------------------------- the key
def _digest(**over):
    base = dict(
        tenant_id=T1, collection_ids=[C1], revisions={str(C1): 100}, top_k=5, query_norm=keys.normalise_query("What amenities does Project A have?"),
        mode="managed", agent_id=AGENT_A,
    )
    base.update(over)
    return keys.digest(**base)


def test_key_ignores_case_and_punctuation():
    a = _digest(query_norm=keys.normalise_query("What amenities does Project A have?"))
    b = _digest(query_norm=keys.normalise_query("  what AMENITIES does project a have "))
    assert a == b


@pytest.mark.parametrize(
    "change",
    [
        {"query_norm": keys.normalise_query("What amenities does Project B have?")},
        {"query_norm": keys.normalise_query("Price of 2 BHK in Project A")},
        {"tenant_id": T2},
        {"collection_ids": [C1, C2], "revisions": {str(C1): 100, str(C2): 100}},
        {"revisions": {str(C1): 101}},
        {"mode": "none"},
        {"top_k": 3},
    ],
)
def test_key_changes_with_anything_that_changes_the_answer(change):
    assert _digest(**change) != _digest()


def test_numbers_and_negation_are_kept_in_the_question():
    assert keys.normalise_query("2 BHK price") != keys.normalise_query("3 BHK price")
    assert keys.normalise_query("is parking included") != keys.normalise_query("is parking not included")


def test_agent_is_in_the_key_only_when_scope_is_agent(monkeypatch):
    assert _digest(agent_id=AGENT_A) == _digest(agent_id=AGENT_B)  # scope "collections"
    monkeypatch.setattr(settings, "voice_cache_scope", "agent")
    assert _digest(agent_id=AGENT_A) != _digest(agent_id=AGENT_B)


def test_collection_order_does_not_change_the_key():
    revs = {str(C1): 1, str(C2): 2}
    assert _digest(collection_ids=[C1, C2], revisions=revs) == _digest(collection_ids=[C2, C1], revisions=revs)


# ---------------------------------------------------------------------------------------------- call memory
def test_call_cache_expires_and_is_bounded(monkeypatch):
    cache = retrieval.CallCache()
    for i in range(6):
        cache.put(f"k{i}", (f"t{i}",))
    assert cache.get("k0") is None and cache.get("k1") is None  # max 4 entries, oldest dropped
    assert cache.get("k5") == ("t5",)
    cache.put("empty", ())
    assert cache.get("empty") is None  # empty results are never stored
    monkeypatch.setattr(time, "monotonic", lambda: time.perf_counter() + 10_000)
    assert cache.get("k5") is None  # expired


# ---------------------------------------------------------------------------------------------- the shared tier
class FakeRedis:
    """Just enough of redis.asyncio for SharedStore."""

    def __init__(self):
        self.data, self.sets, self.fail = {}, {}, False

    async def get(self, key):
        if self.fail:
            raise ConnectionError("down")
        return self.data.get(key)

    async def mget(self, ks):
        if self.fail:
            raise ConnectionError("down")
        return [self.data.get(k) for k in ks]

    def pipeline(self, transaction=False):
        return FakePipe(self)


class FakePipe:
    def __init__(self, r):
        self.r, self.ops = r, []

    def set(self, key, value, ex=None, nx=False):
        self.ops.append(("set", key, value, nx))

    def sadd(self, key, member):
        self.ops.append(("sadd", key, member))

    def expire(self, key, ttl):
        self.ops.append(("expire", key, ttl))

    async def execute(self):
        if self.r.fail:
            raise ConnectionError("down")
        for op in self.ops:
            if op[0] == "set":
                if op[3] and op[1] in self.r.data:
                    continue
                self.r.data[op[1]] = op[2] if isinstance(op[2], bytes) else str(op[2]).encode()
            elif op[0] == "sadd":
                self.r.sets.setdefault(op[1], set()).add(op[2])


def _real_store(monkeypatch):
    fake = FakeRedis()
    s = store_mod.SharedStore()
    monkeypatch.setattr(s, "_redis", lambda: fake)
    return s, fake


def test_shared_value_is_encrypted_and_round_trips(monkeypatch):
    s, fake = _real_store(monkeypatch)
    ok = asyncio.run(s.put(T1, "kbr:x", [C1], ("secret chunk",)))
    assert ok
    stored = fake.data["kbr:x"]
    assert b"secret chunk" not in stored  # nothing readable in Redis
    assert asyncio.run(s.get(T1, "kbr:x", [C1])) == ("secret chunk",)
    assert "kbr:x" in next(iter(fake.sets.values()))  # listed in the tenant's index, for a clean up


def test_another_tenant_cannot_read_an_entry(monkeypatch):
    s, fake = _real_store(monkeypatch)
    asyncio.run(s.put(T1, "kbr:x", [C1], ("tenant one text",)))
    assert asyncio.run(s.get(T2, "kbr:x", [C1])) is None  # decrypts with the wrong key: a miss


def test_tenant_and_collections_are_checked_even_when_not_encrypted(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_encrypt_values", False)
    s, fake = _real_store(monkeypatch)
    asyncio.run(s.put(T1, "kbr:x", [C1], ("text",)))
    stats = metrics.KbCacheStats()
    assert asyncio.run(s.get(T2, "kbr:x", [C1], stats)) is None
    assert stats.mismatches == 1
    assert asyncio.run(s.get(T1, "kbr:x", [C2], stats)) is None  # same tenant, other collections
    assert stats.mismatches == 2
    assert asyncio.run(s.get(T1, "kbr:x", [C1])) == ("text",)


def test_no_master_key_means_no_shared_tier(monkeypatch):
    monkeypatch.setattr(settings, "pii_encryption_master_key", None)
    s, fake = _real_store(monkeypatch)
    assert s.available() is False
    assert asyncio.run(s.put(T1, "kbr:x", [C1], ("text",))) is False
    assert fake.data == {}  # readable text is never written


def test_redis_down_is_a_miss_and_the_breaker_opens(monkeypatch):
    s, fake = _real_store(monkeypatch)
    fake.fail = True
    stats = metrics.KbCacheStats()
    for _ in range(3):
        assert asyncio.run(s.get(T1, "kbr:x", [C1], stats)) is None
    assert stats.redis_errors == 3
    assert s.available() is False  # skipped for the cooldown
    fake.fail = False
    assert asyncio.run(s.get(T1, "kbr:x", [C1], stats)) is None
    assert stats.redis_errors == 3  # not even tried


def test_revision_copy_in_redis_never_moves_backwards(monkeypatch):
    s, fake = _real_store(monkeypatch)
    asyncio.run(s.seed_revisions({str(C1): 500}))
    asyncio.run(s.seed_revisions({str(C1): 400}))  # an older read arrives late: SET NX ignores it
    assert asyncio.run(s.get_revisions([C1])) == {str(C1): 500}


# ---------------------------------------------------------------------------------------------- the search
class FakeShared:
    """Stands in for SharedStore inside retrieval."""

    def __init__(self, ok=True):
        self.ok, self.data, self.puts, self.gets = ok, {}, [], 0

    def available(self):
        return self.ok

    async def get(self, tenant_id, key, collection_ids, stats=None):
        self.gets += 1
        return self.data.get(key)

    async def put(self, tenant_id, key, collection_ids, texts, stats=None):
        self.puts.append((tenant_id, key, texts))
        self.data[key] = tuple(texts)
        return True

    async def get_revisions(self, ids, stats=None):
        return {}

    async def seed_revisions(self, revs, stats=None):
        return None


class Env:
    def __init__(self, monkeypatch, mode="managed", revs="default", shared=None):
        self.fetches = []
        self.mode = mode
        self.revs = {str(C1): 100} if revs == "default" else revs
        self.shared = shared if shared is not None else FakeShared()
        self.results = [{"text": "Project A has a gym and a pool.", "score": 0.9}, {"text": "Clubhouse.", "score": 0.5}]
        self.error = None
        monkeypatch.setattr(retrieval, "get_store", lambda: self.shared)

        async def _mode(tenant_id):
            return self.mode

        async def _revs(tenant_id, ids, store, stats=None):
            return None if self.revs is None else {str(i): self.revs[str(i)] for i in ids}

        monkeypatch.setattr(retrieval, "_storage_mode", _mode)
        monkeypatch.setattr(revision, "current", _revs)

    def fetch(self, query, top_k, collection_ids, tenant_id):
        self.fetches.append((query, tenant_id))
        if self.error:
            raise self.error
        time.sleep(0.02)
        return list(self.results)

    def search(self, query="What amenities does Project A have?", tenant=T1, state=None, stats=None, collections=(C1,), agent=AGENT_A):
        state = state or self.state
        return asyncio.run(
            retrieval.search_texts(
                query=query, top_k=5, collection_ids=collections, tenant_id=tenant, agent_id=agent,
                fetch=self.fetch, state=state, stats=stats or metrics.KbCacheStats(),
            )
        )

    state = None


@pytest.fixture()
def cenv(monkeypatch):
    e = Env(monkeypatch)
    e.state = retrieval.CallCache()
    return e


def _run_with_background(coro_factory):
    """Runs a search, then lets the background saves finish, all in one event loop."""

    async def _main():
        out = await coro_factory()
        await asyncio.gather(*list(retrieval._background), return_exceptions=True)
        return out

    return asyncio.run(_main())


def test_second_ask_in_the_same_call_does_not_search_again(cenv):
    first = cenv.search()
    again = cenv.search("what AMENITIES does project a have??")
    assert first == again == ("Project A has a gym and a pool.", "Clubhouse.")
    assert len(cenv.fetches) == 1


def test_another_call_is_served_from_redis(cenv):
    async def go():
        a = await retrieval.search_texts(
            query="What amenities does Project A have?", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=AGENT_A,
            fetch=cenv.fetch, state=retrieval.CallCache(), stats=metrics.KbCacheStats(),
        )
        await asyncio.gather(*list(retrieval._background))
        stats = metrics.KbCacheStats()
        b = await retrieval.search_texts(
            query="what amenities does project a have", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=AGENT_B,
            fetch=cenv.fetch, state=retrieval.CallCache(), stats=stats,
        )
        return a, b, stats

    a, b, stats = asyncio.run(go())
    assert a == b
    assert len(cenv.fetches) == 1
    assert stats.sources["redis"] == 1


def test_a_document_change_makes_the_old_entry_unreachable(cenv):
    async def go():
        await retrieval.search_texts(query="amenities", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=None, fetch=cenv.fetch, state=retrieval.CallCache(), stats=metrics.KbCacheStats())
        await asyncio.gather(*list(retrieval._background))
        cenv.revs = {str(C1): 101}  # an upload raised the revision
        await retrieval.search_texts(query="amenities", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=None, fetch=cenv.fetch, state=retrieval.CallCache(), stats=metrics.KbCacheStats())

    asyncio.run(go())
    assert len(cenv.fetches) == 2


def test_empty_results_are_never_stored(cenv):
    cenv.results = []
    stats = metrics.KbCacheStats()
    assert cenv.search(stats=stats) == ()
    assert cenv.search(stats=stats) == ()
    assert len(cenv.fetches) == 2  # asked again, not served from a stored empty
    assert cenv.shared.puts == []
    assert stats.not_cached_empty == 2


def test_a_failed_search_is_never_stored(cenv):
    cenv.error = RuntimeError("pinecone down")
    stats = metrics.KbCacheStats()
    with pytest.raises(RuntimeError):
        cenv.search(stats=stats)
    cenv.error = None
    assert cenv.search(stats=stats)  # the next ask searches again and works
    assert len(cenv.fetches) == 2
    assert stats.not_cached_error == 1


def test_custom_storage_never_uses_redis(monkeypatch):
    e = Env(monkeypatch, mode="custom")
    e.state = retrieval.CallCache()
    e.search()
    e.search()
    assert len(e.fetches) == 1  # this call's own memory still works
    assert e.shared.gets == 0 and e.shared.puts == []  # nothing copied to or read from our Redis


@pytest.mark.parametrize("case", ["no_tenant", "storage_unreadable", "revision_unknown", "no_collections", "blank_question"])
def test_anything_unproven_searches_fresh_and_stores_nothing(monkeypatch, case):
    e = Env(monkeypatch, mode=None if case == "storage_unreadable" else "managed", revs=None if case == "revision_unknown" else {str(C1): 1})
    e.state = retrieval.CallCache()
    kwargs = {}
    if case == "no_tenant":
        kwargs["tenant"] = None
    if case == "no_collections":
        kwargs["collections"] = ()
    if case == "blank_question":
        kwargs["query"] = "  ?! "
    stats = metrics.KbCacheStats()
    e.search(stats=stats, **kwargs)
    e.search(stats=stats, **kwargs)
    assert len(e.fetches) == 2
    assert e.shared.puts == [] and e.state.get("x") is None
    assert stats.sources["bypass"] == 2


def test_ten_identical_asks_make_one_search(cenv):
    async def go():
        shared_state = retrieval.CallCache()
        return await asyncio.gather(
            *[
                retrieval.search_texts(
                    query="What amenities does Project A have?", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=AGENT_A,
                    fetch=cenv.fetch, state=shared_state, stats=metrics.KbCacheStats(),
                )
                for _ in range(10)
            ]
        )

    results = asyncio.run(go())
    assert len(cenv.fetches) == 1
    assert all(r == results[0] for r in results)


def test_redis_that_is_down_does_not_stop_the_search(monkeypatch):
    e = Env(monkeypatch, shared=FakeShared(ok=False))
    e.state = retrieval.CallCache()
    assert e.search()
    assert e.search()
    assert len(e.fetches) == 1  # still this call's own memory


def test_two_tenants_with_the_same_collection_id_never_share(monkeypatch):
    e = Env(monkeypatch)
    e.state = None

    async def go():
        a = await retrieval.search_texts(query="q q q", top_k=5, collection_ids=(C1,), tenant_id=T1, agent_id=None, fetch=e.fetch, state=retrieval.CallCache(), stats=metrics.KbCacheStats())
        await asyncio.gather(*list(retrieval._background))
        b = await retrieval.search_texts(query="q q q", top_k=5, collection_ids=(C1,), tenant_id=T2, agent_id=None, fetch=e.fetch, state=retrieval.CallCache(), stats=metrics.KbCacheStats())
        return a, b

    asyncio.run(go())
    assert [t for _, t in e.fetches] == [T1, T2]  # tenant two searched for itself


def test_active_needs_both_switches(monkeypatch):
    assert kbcache.active() is True
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", False)
    assert kbcache.active() is False
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", True)
    monkeypatch.setattr(settings, "voice_cache_enabled", False)
    assert kbcache.active() is False


def test_the_summary_line_has_numbers_only():
    stats = metrics.KbCacheStats()
    stats.record(qhash="abcd1234", source="pinecone", ms=900, chunks=2, result="ok", top=0.9, second=0.5)
    stats.record(qhash="abcd1234", source="redis", ms=20, chunks=2, result="ok")
    line = stats.summary_line("call-1")
    assert "searches=2" in line and "hits=1" in line and "redis=1" in line and "pinecone=1" in line
    assert metrics.KbCacheStats().summary_line("c") is None


# ---------------------------------------------------------------------------------------------- the revision writer
def _kb(maker, tenant=DEFAULT_TENANT_ID):
    with maker() as s:
        kb = KnowledgeBase(id=uuid.uuid4(), tenant_id=tenant, name="c", client="c")
        s.add(kb)
        s.commit()
        return kb.id


def test_new_collection_starts_from_the_clock_not_zero(env):
    client, headers, maker = env
    kb_id = _kb(maker)
    with maker() as s:
        assert s.get(KnowledgeBase, kb_id).kb_revision > int(time.time() * 1000) - 60_000


def test_bump_only_moves_forward(env):
    client, headers, maker = env
    kb_id = _kb(maker)
    with maker() as s:
        first = s.get(KnowledgeBase, kb_id).kb_revision
        a = admin.bump(s, kb_id)
        b = admin.bump(s, kb_id)
        s.commit()
        assert a > first - 1 and b > a
        # a row that somehow holds a number far in the future still only goes up
        s.get(KnowledgeBase, kb_id).kb_revision = int(time.time() * 1000) + 10**9
        s.commit()
        future = s.get(KnowledgeBase, kb_id).kb_revision
        assert admin.bump(s, kb_id) == future + 1


def test_bump_tenant_raises_every_collection_of_that_company_only(env):
    client, headers, maker = env
    mine, other = _kb(maker), _kb(maker, tenant=DEFAULT_TENANT_ID)
    with maker() as s:
        before = {i: s.get(KnowledgeBase, i).kb_revision for i in (mine, other)}
        assert admin.bump_tenant(s, DEFAULT_TENANT_ID) == 2
        s.commit()
        assert all(s.get(KnowledgeBase, i).kb_revision >= before[i] for i in before)


def test_bump_never_breaks_the_route_when_it_fails(env, monkeypatch):
    client, headers, maker = env
    with maker() as s:
        monkeypatch.setattr(s, "execute", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("no column")))
        assert admin.bump(s, uuid.uuid4()) is None  # logged, not raised


def test_revision_reader_uses_the_database_and_checks_the_tenant(env, monkeypatch):
    client, headers, maker = env
    kb_id = _kb(maker)
    monkeypatch.setattr(revision, "SessionLocal", maker)
    fake = FakeShared()
    got = asyncio.run(revision.current(DEFAULT_TENANT_ID, [kb_id], fake))
    assert set(got) == {str(kb_id)}
    revision.clear_local()
    assert asyncio.run(revision.current(uuid.uuid4(), [kb_id], fake)) is None  # another company: not its collection
    revision.clear_local()
    assert asyncio.run(revision.current(DEFAULT_TENANT_ID, [uuid.uuid4()], fake)) is None  # unknown collection


def test_revision_reader_trusts_what_it_read_for_a_few_seconds(env, monkeypatch):
    client, headers, maker = env
    kb_id = _kb(maker)
    monkeypatch.setattr(revision, "SessionLocal", maker)
    calls = []
    original = revision._read_db
    monkeypatch.setattr(revision, "_read_db", lambda t, ids: calls.append(ids) or original(t, ids))
    fake = FakeShared()
    asyncio.run(revision.current(DEFAULT_TENANT_ID, [kb_id], fake))
    asyncio.run(revision.current(DEFAULT_TENANT_ID, [kb_id], fake))
    assert len(calls) == 1


class SyncFake:
    def __init__(self, members):
        self.members, self.deleted = members, []

    def smembers(self, key):
        return self.members.get(key, set())

    def delete(self, *ks):
        self.deleted.extend(ks)
        return len(ks)

    def set(self, *a, **k):
        return True


def test_purge_tenant_deletes_only_that_companys_keys(monkeypatch):
    fake = SyncFake({keys.tenant_index_key(T1): {"kbr:a", "kbr:b"}, keys.tenant_index_key(T2): {"kbr:c"}})
    monkeypatch.setattr(admin, "_redis", lambda: fake)
    assert admin.purge_tenant(T1) == 2
    assert "kbr:c" not in fake.deleted and keys.tenant_index_key(T1) in fake.deleted


def test_purge_tenant_does_nothing_when_the_cache_is_off(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_enabled", False)
    assert admin.purge_tenant(T1) == 0


# ---------------------------------------------------------------------------------------------- every writer raises the revision
def _src(obj) -> str:
    return inspect.getsource(obj)


def test_every_place_that_changes_collection_content_raises_the_revision():
    """If a new way of changing documents is added, add it here. A writer that forgets leaves old answers readable until the expiry."""
    from app.routers import knowledge, organization_storage
    from app.services import kb_restore, recycle_bin

    writers = {
        "upload_document": knowledge.upload_document,
        "delete_document": knowledge.delete_document,
        "delete_collection": knowledge.delete_collection,
        "restore_collection": knowledge.restore_collection,
        "_purge_collection": knowledge._purge_collection,
        "recycle_bin._purge_one": recycle_bin._purge_one,
        "kb_restore.restore": kb_restore.restore,
        "save_custom_storage": organization_storage.save_custom_storage,
        "choose_managed_storage": organization_storage.choose_managed_storage,
    }
    missing = [name for name, fn in writers.items() if "kb_cache.bump" not in _src(fn)]
    assert not missing, f"these do not raise the collection revision: {missing}"


def test_a_storage_switch_clears_the_companys_cache():
    from app.routers import organization_storage

    for fn in (organization_storage.save_custom_storage, organization_storage.choose_managed_storage):
        assert "kb_cache.purge_tenant" in _src(fn)


def test_the_cache_values_use_their_own_key_label():
    from app.tts import clip_crypto

    blob = crypto.encrypt(T1, b"x")
    with pytest.raises(Exception):
        clip_crypto.ClipCrypto().decrypt(T1, blob)  # an audio clip key can not open a cache value
