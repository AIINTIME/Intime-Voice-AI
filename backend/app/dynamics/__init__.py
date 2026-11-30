"""H17 conversation dynamics: turn-taking, acknowledgements, fillers, barge-in, pacing and pronunciation for live calls.

Decisions live here (controller.py and the policy modules). Playing audio and calling the SDK stay in app/livekit/agent_session.py.
Every behaviour is behind its own flag, all off by default (app/dynamics/flags.py).
"""
