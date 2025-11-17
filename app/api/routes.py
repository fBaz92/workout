from __future__ import annotations

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from ..extensions import db
from ..models import (
    ExerciseSetEntry,
    ExerciseType,
    SessionExercise,
    WorkoutSession,
)
from ..services import stats_service, workout_service

api_bp = Blueprint("api", __name__)


def _session_for_user(session_id: int) -> WorkoutSession | None:
    return WorkoutSession.query.filter_by(id=session_id, user_id=current_user.id).first()


def _session_exercise_for_user(exercise_id: int) -> SessionExercise | None:
    return SessionExercise.query.join(WorkoutSession).filter(
        SessionExercise.id == exercise_id,
        WorkoutSession.user_id == current_user.id,
    ).first()


def _set_for_user(set_id: int) -> ExerciseSetEntry | None:
    return ExerciseSetEntry.query.join(SessionExercise).join(WorkoutSession).filter(
        ExerciseSetEntry.id == set_id,
        WorkoutSession.user_id == current_user.id,
    ).first()


def _status_from_error(message: str) -> int:
    text = message.lower()
    return 404 if "non trovat" in text else 400


@api_bp.route("/plans", methods=["GET", "POST"])
@login_required
def plans():
    if request.method == "GET":
        only_active = request.args.get("only_active") == "true"
        return jsonify(workout_service.list_plans(current_user, only_active=only_active))

    payload = request.get_json(force=True)
    try:
        plan = workout_service.create_or_update_plan(current_user, payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(workout_service.flatten_plan(plan)), 201


@api_bp.route("/plans/<int:plan_id>", methods=["GET", "PUT", "DELETE"])
@login_required
def plan_detail(plan_id: int):
    plan = workout_service.get_plan(current_user, plan_id)
    if not plan:
        return jsonify({"error": "Piano non trovato"}), 404

    if request.method == "GET":
        return jsonify(workout_service.flatten_plan(plan))

    if request.method == "DELETE":
        workout_service.delete_plan(plan)
        return ("", 204)

    payload = request.get_json(force=True)
    try:
        workout_service.create_or_update_plan(current_user, payload, plan=plan)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(workout_service.flatten_plan(plan))


@api_bp.route("/sessions", methods=["GET", "POST"])
@login_required
def sessions():
    if request.method == "GET":
        sessions = workout_service.list_active_sessions(current_user)
        return jsonify([workout_service.session_payload(s) for s in sessions])

    payload = request.get_json(force=True)
    training_day_id = payload.get("training_day_id")
    if not training_day_id:
        return jsonify({"error": "training_day_id richiesto"}), 400
    try:
        training_day_id = int(training_day_id)
    except (TypeError, ValueError):
        return jsonify({"error": "training_day_id non valido"}), 400
    session = workout_service.start_session(
        current_user, training_day_id, payload.get("notes")
    )
    return jsonify(workout_service.session_payload(session)), 201


@api_bp.route("/sessions/<int:session_id>/resume", methods=["POST"])
@login_required
def resume_session(session_id: int):
    session = _session_for_user(session_id)
    if not session:
        return jsonify({"error": "Sessione non trovata"}), 404
    workout_service.resume_session(session)
    return jsonify(workout_service.session_payload(session))


@api_bp.route("/sessions/<int:session_id>/complete", methods=["POST"])
@login_required
def complete_session(session_id: int):
    session = _session_for_user(session_id)
    if not session:
        return jsonify({"error": "Sessione non trovata"}), 404
    workout_service.complete_session(session)
    return jsonify(workout_service.session_payload(session))


@api_bp.route("/sessions/history", methods=["GET"])
@login_required
def session_history():
    sessions = workout_service.list_all_sessions(current_user)
    return jsonify([workout_service.session_payload(session) for session in sessions])


@api_bp.route("/sessions/<int:session_id>", methods=["GET", "PATCH", "DELETE"])
@login_required
def update_session(session_id: int):
    session = _session_for_user(session_id)
    if not session:
        return jsonify({"error": "Sessione non trovata"}), 404

    if request.method == "GET":
        return jsonify(workout_service.session_payload(session))

    if request.method == "DELETE":
        workout_service.delete_session(session)
        return ("", 204)

    payload = request.get_json(force=True)
    workout_service.update_session_meta(session, payload)
    return jsonify(workout_service.session_payload(session))


@api_bp.route("/sessions/<int:session_id>/exercises", methods=["POST"])
@login_required
def add_exercise(session_id: int):
    session = _session_for_user(session_id)
    if not session:
        return jsonify({"error": "Sessione non trovata"}), 404
    payload = request.get_json(force=True)
    name = payload.get("name")
    exercise_type = payload.get("type")
    if not name or not exercise_type:
        return jsonify({"error": "name e type sono obbligatori"}), 400
    try:
        exercise_enum = ExerciseType(exercise_type)
    except ValueError:
        return jsonify({"error": "Tipo esercizio non valido"}), 400
    exercise = workout_service.add_session_exercise(
        session, name, exercise_enum, payload.get("position")
    )
    return jsonify(
        {
            "id": exercise.id,
            "name": exercise.name,
            "type": exercise.exercise_type.value,
            "sets": [],
        }
    ), 201


@api_bp.route("/exercises", methods=["GET", "POST"])
@login_required
def exercises():
    if request.method == "GET":
        query = request.args.get("q")
        exercise_type = request.args.get("type")
        difficulty = request.args.get("difficulty")
        return jsonify(
            workout_service.list_exercises(
                current_user,
                query=query,
                exercise_type=exercise_type,
                difficulty=difficulty,
            )
        )
    payload = request.get_json(force=True)
    try:
        exercise = workout_service.create_exercise(current_user, payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(exercise), 201


@api_bp.route("/exercises/<int:exercise_id>", methods=["PUT", "DELETE"])
@login_required
def update_exercise_definition(exercise_id: int):
    if request.method == "DELETE":
        try:
            workout_service.delete_exercise(current_user, exercise_id)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), _status_from_error(str(exc))
        return ("", 204)
    payload = request.get_json(force=True)
    try:
        exercise = workout_service.update_exercise(current_user, exercise_id, payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), _status_from_error(str(exc))
    return jsonify(exercise)


@api_bp.route("/exercises/<int:exercise_id>/sets", methods=["POST"])
@login_required
def add_or_update_set(exercise_id: int):
    session_exercise = _session_exercise_for_user(exercise_id)
    if not session_exercise:
        return jsonify({"error": "Esercizio non trovato"}), 404

    payload = request.get_json(force=True)
    numbers = {}
    if payload.get("weight") is not None:
        try:
            numbers["weight"] = float(payload["weight"])
        except (TypeError, ValueError):
            numbers["weight"] = None
    if payload.get("repetitions") is not None:
        try:
            numbers["repetitions"] = int(payload["repetitions"])
        except (TypeError, ValueError):
            numbers["repetitions"] = None
    if payload.get("duration_seconds") is not None:
        try:
            numbers["duration_seconds"] = int(payload["duration_seconds"])
        except (TypeError, ValueError):
            numbers["duration_seconds"] = None
    if payload.get("distance_meters") is not None:
        try:
            numbers["distance_meters"] = float(payload["distance_meters"])
        except (TypeError, ValueError):
            numbers["distance_meters"] = None
    entry = workout_service.add_or_update_set_entry(session_exercise, {**payload, **numbers})
    return jsonify(
        {
            "id": entry.id,
            "set_index": entry.set_index,
            "weight": entry.weight,
            "repetitions": entry.repetitions,
            "duration_seconds": entry.duration_seconds,
            "distance_meters": entry.distance_meters,
        }
    )


@api_bp.route("/sets/<int:set_id>", methods=["DELETE"])
@login_required
def delete_set(set_id: int):
    entry = _set_for_user(set_id)
    if not entry:
        return jsonify({"error": "Serie non trovata"}), 404
    db.session.delete(entry)
    db.session.commit()
    return ("", 204)


@api_bp.route("/weight", methods=["POST"])
@login_required
def log_weight():
    payload = request.get_json(force=True)
    weight = payload.get("weight")
    if weight is None:
        return jsonify({"error": "weight obbligatorio"}), 400
    try:
        weight_value = float(weight)
    except (TypeError, ValueError):
        return jsonify({"error": "Formato peso non valido"}), 400
    entry = workout_service.log_weight(current_user, weight_value)
    return jsonify({"id": entry.id, "weight": entry.weight_kg, "recorded_at": entry.recorded_at.isoformat()})


@api_bp.route("/stats", methods=["GET"])
@login_required
def stats():
    return jsonify(stats_service.stats_payload(current_user))
