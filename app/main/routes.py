from __future__ import annotations

import io
from datetime import datetime

from flask import Blueprint, Response, current_app, render_template, send_file, abort
from flask_login import current_user, login_required

from ..services import stats_service, workout_service

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
@login_required
def dashboard():
    plans = workout_service.list_plans(current_user)
    sessions = workout_service.list_active_sessions(current_user)
    stats = stats_service.stats_payload(current_user)
    return render_template(
        "dashboard.html",
        plans=plans,
        sessions=[workout_service.session_payload(s) for s in sessions],
        stats=stats,
        suggestion_hours=current_app.config["MAX_ACTIVE_SESSION_WINDOW_HOURS"],
    )


@main_bp.route("/reports/progress")
@login_required
def download_report() -> Response:
    stats = stats_service.stats_payload(current_user)
    html = render_template(
        "reports/progress.html",
        stats=stats,
        user=current_user,
        generated_at=datetime.utcnow(),
    )
    buffer = io.BytesIO()
    buffer.write(html.encode("utf-8"))
    buffer.seek(0)
    filename = f"workout-report-{datetime.utcnow().date().isoformat()}.html"
    return send_file(
        buffer,
        mimetype="text/html",
        as_attachment=True,
        download_name=filename,
    )


@main_bp.route("/exercises")
@login_required
def exercises_page():
    return render_template("exercises.html")


@main_bp.route("/plans")
@login_required
def plans_page():
    return render_template("plans.html")


@main_bp.route("/sessions")
@login_required
def sessions_page():
    return render_template("sessions.html")


@main_bp.route("/sessions/<int:session_id>")
@login_required
def session_detail(session_id: int):
    session = workout_service.get_session(current_user, session_id)
    if not session:
        abort(404)
    session_payload = workout_service.session_payload(session)
    return render_template("session_detail.html", session=session_payload)


@main_bp.route("/plans/<int:plan_id>")
@login_required
def plan_detail(plan_id: int):
    plan = workout_service.get_plan(current_user, plan_id)
    if not plan:
        abort(404)
    plan_payload = workout_service.flatten_plan(plan)
    stats_payload = workout_service.plan_statistics(plan)
    return render_template(
        "plan_detail.html",
        plan=plan_payload,
        stats=stats_payload,
    )
