from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Iterable

from flask import current_app
from sqlalchemy import desc, func

from ..extensions import db
from ..models import (
    DayExercise,
    ExerciseDefinition,
    ExerciseSetEntry,
    ExerciseType,
    SessionExercise,
    TrainingDay,
    TrainingPlan,
    User,
    UserWeightEntry,
    WorkoutSession,
    WorkoutSessionStatus,
)


def create_or_update_plan(
    user: User, payload: dict[str, Any], plan: TrainingPlan | None = None
) -> TrainingPlan:
    is_new = plan is None
    if plan is None:
        plan = TrainingPlan(
            user_id=user.id,
            title=payload.get("title", "Nuovo piano"),
            goal=payload.get("goal"),
            is_active=payload.get("is_active", True),
            trainer_name=payload.get("trainer_name"),
            start_date=_parse_date(payload.get("start_date")),
            notes=payload.get("notes"),
        )
        db.session.add(plan)
        db.session.flush()
    else:
        plan.title = payload.get("title", plan.title)
        plan.goal = payload.get("goal", plan.goal)
        plan.is_active = payload.get("is_active", plan.is_active)
        if "trainer_name" in payload:
            plan.trainer_name = payload.get("trainer_name")
        if "start_date" in payload:
            plan.start_date = _parse_date(payload.get("start_date"))
        if "notes" in payload:
            plan.notes = payload.get("notes")

    if is_new or "days" in payload:
        days_payload = payload.get("days", [])
        _rebuild_plan_days(plan, user, days_payload)

    db.session.commit()
    return plan


def _rebuild_plan_days(plan: TrainingPlan, user: User, days_payload: list[dict[str, Any]]) -> None:
    for existing_day in list(plan.days):
        db.session.delete(existing_day)
    db.session.flush()

    for position, day_payload in enumerate(days_payload, start=1):
        day = TrainingDay(
            plan_id=plan.id,
            title=day_payload.get("title", f"Giorno {position}"),
            position=position,
            notes=day_payload.get("notes"),
        )
        db.session.add(day)
        db.session.flush()

        exercises_payload = day_payload.get("exercises", [])
        if not exercises_payload:
            continue

        for ex_position, exercise_payload in enumerate(exercises_payload, start=1):
            exercise_id = exercise_payload.get("exercise_id")
            if exercise_id is None:
                raise ValueError("exercise_id obbligatorio per ogni esercizio del piano")
            try:
                exercise_id = int(exercise_id)
            except (TypeError, ValueError) as exc:
                raise ValueError("exercise_id non valido") from exc
            exercise = ExerciseDefinition.query.filter_by(
                id=exercise_id, user_id=user.id
            ).first()
            if not exercise:
                raise ValueError("Esercizio non trovato per questo utente")
            db.session.add(
                DayExercise(
                    day_id=day.id,
                    exercise_id=exercise.id,
                    position=ex_position,
                    target_sets=exercise_payload.get("target_sets", 3),
                    target_reps=exercise_payload.get("target_reps"),
                    target_duration_seconds=exercise_payload.get("target_duration_seconds"),
                    notes=exercise_payload.get("notes"),
                )
            )


def start_session(user: User, training_day_id: int, notes: str | None = None) -> WorkoutSession:
    day = TrainingDay.query.join(TrainingPlan).filter(
        TrainingDay.id == training_day_id, TrainingPlan.user_id == user.id
    ).first()
    if not day:
        raise ValueError("Training day not found")

    session = WorkoutSession(
        user_id=user.id,
        plan_id=day.plan_id,
        training_day_id=day.id,
        title=f"{day.plan.title} • {day.title}",
        status=WorkoutSessionStatus.IN_PROGRESS,
        notes=notes,
    )
    db.session.add(session)
    db.session.flush()

    for idx, day_ex in enumerate(day.exercises, start=1):
        db.session.add(
            SessionExercise(
                session_id=session.id,
                template_exercise_id=day_ex.id,
                exercise_type=day_ex.exercise.type,
                name=day_ex.exercise.name,
                position=idx,
            )
        )

    session.touch()
    db.session.commit()
    return session


def resume_session(session: WorkoutSession) -> WorkoutSession:
    session.status = WorkoutSessionStatus.IN_PROGRESS
    session.touch()
    db.session.commit()
    return session


def add_session_exercise(
    session: WorkoutSession, name: str, exercise_type: ExerciseType, position: int | None = None
) -> SessionExercise:
    if position is None:
        position = len(session.exercises) + 1

    session_exercise = SessionExercise(
        session_id=session.id,
        exercise_type=exercise_type,
        name=name,
        position=position,
    )
    db.session.add(session_exercise)
    session.touch()
    db.session.commit()
    return session_exercise


def add_or_update_set_entry(
    session_exercise: SessionExercise,
    payload: dict[str, Any],
) -> ExerciseSetEntry:
    set_id = payload.get("id")
    if set_id:
        entry = ExerciseSetEntry.query.filter_by(
            id=set_id, session_exercise_id=session_exercise.id
        ).first()
        if not entry:
            raise ValueError("Set entry not found")
    else:
        entry = ExerciseSetEntry(
            session_exercise_id=session_exercise.id,
            set_index=len(session_exercise.set_entries) + 1,
        )
        db.session.add(entry)

    entry.weight = payload.get("weight")
    entry.repetitions = payload.get("repetitions")
    entry.duration_seconds = payload.get("duration_seconds")
    entry.distance_meters = payload.get("distance_meters")
    session_exercise.session.touch()
    db.session.commit()
    return entry


def complete_session(session: WorkoutSession) -> WorkoutSession:
    session.mark_complete()
    db.session.commit()
    return session


def list_active_sessions(user: User) -> list[WorkoutSession]:
    max_hours = current_app.config["MAX_ACTIVE_SESSION_WINDOW_HOURS"]
    cutoff = datetime.utcnow() - timedelta(hours=max_hours)
    return (
        WorkoutSession.query.filter_by(user_id=user.id)
        .filter(WorkoutSession.last_active_at >= cutoff)
        .filter(WorkoutSession.status != WorkoutSessionStatus.COMPLETED)
        .order_by(desc(WorkoutSession.last_active_at))
        .all()
    )


def log_weight(user: User, weight_kg: float) -> UserWeightEntry:
    entry = UserWeightEntry(user_id=user.id, weight_kg=weight_kg)
    db.session.add(entry)
    db.session.commit()
    return entry


def exercise_payload(exercise: ExerciseDefinition) -> dict[str, Any]:
    return {
        "id": exercise.id,
        "name": exercise.name,
        "type": exercise.type.value,
        "description": exercise.default_description,
        "video_url": exercise.video_url,
        "primary_muscle": exercise.primary_muscle,
        "secondary_muscles": _decode_secondary_muscles(exercise.secondary_muscles),
        "equipment": exercise.equipment,
        "difficulty": exercise.difficulty,
        "default_rest_seconds": exercise.default_rest_seconds,
        "default_sets": exercise.default_sets,
        "default_reps": exercise.default_reps,
    }


def list_exercises(
    user: User, query: str | None = None, exercise_type: str | None = None, difficulty: str | None = None
) -> list[dict[str, Any]]:
    exercises_query = ExerciseDefinition.query.filter_by(user_id=user.id)
    if query:
        like_pattern = f"%{query.lower()}%"
        exercises_query = exercises_query.filter(
            db.func.lower(ExerciseDefinition.name).like(like_pattern)
            | db.func.lower(ExerciseDefinition.primary_muscle).like(like_pattern)
            | db.func.lower(ExerciseDefinition.equipment).like(like_pattern)
        )
    if exercise_type:
        try:
            exercises_query = exercises_query.filter(ExerciseDefinition.type == ExerciseType(exercise_type))
        except ValueError:
            pass
    if difficulty:
        exercises_query = exercises_query.filter(ExerciseDefinition.difficulty == difficulty)
    exercises_query = exercises_query.order_by(ExerciseDefinition.name)
    return [exercise_payload(ex) for ex in exercises_query]


def create_exercise(user: User, payload: dict[str, Any]) -> dict[str, Any]:
    name = payload.get("name")
    type_value = payload.get("type")
    if not name or not type_value:
        raise ValueError("Nome e tipo obbligatori")
    try:
        exercise_type = ExerciseType(type_value)
    except ValueError as exc:
        raise ValueError("Tipo esercizio non valido") from exc
    if ExerciseDefinition.query.filter_by(user_id=user.id, name=name).first():
        raise ValueError("Esercizio già presente")
    exercise = ExerciseDefinition(
        user_id=user.id,
        name=name.strip(),
        type=exercise_type,
        default_description=payload.get("description"),
        video_url=payload.get("video_url"),
        primary_muscle=payload.get("primary_muscle"),
        secondary_muscles=_encode_secondary_muscles(payload.get("secondary_muscles")),
        equipment=payload.get("equipment"),
        difficulty=payload.get("difficulty"),
        default_rest_seconds=_to_int(payload.get("default_rest_seconds")),
        default_sets=_to_int(payload.get("default_sets")),
        default_reps=_to_int(payload.get("default_reps")),
    )
    db.session.add(exercise)
    db.session.commit()
    return exercise_payload(exercise)


def update_exercise(user: User, exercise_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    exercise = ExerciseDefinition.query.filter_by(id=exercise_id, user_id=user.id).first()
    if not exercise:
        raise ValueError("Esercizio non trovato")
    if "name" in payload and payload.get("name"):
        exercise.name = payload["name"].strip()
    if "type" in payload:
        try:
            exercise.type = ExerciseType(payload["type"])
        except ValueError as exc:
            raise ValueError("Tipo esercizio non valido") from exc
    if "description" in payload:
        exercise.default_description = payload.get("description")
    if "video_url" in payload:
        exercise.video_url = payload.get("video_url")
    if "primary_muscle" in payload:
        exercise.primary_muscle = payload.get("primary_muscle")
    if "secondary_muscles" in payload:
        exercise.secondary_muscles = _encode_secondary_muscles(payload.get("secondary_muscles"))
    if "equipment" in payload:
        exercise.equipment = payload.get("equipment")
    if "difficulty" in payload:
        exercise.difficulty = payload.get("difficulty")
    if "default_rest_seconds" in payload:
        exercise.default_rest_seconds = _to_int(payload.get("default_rest_seconds"))
    if "default_sets" in payload:
        exercise.default_sets = _to_int(payload.get("default_sets"))
    if "default_reps" in payload:
        exercise.default_reps = _to_int(payload.get("default_reps"))
    db.session.commit()
    return exercise_payload(exercise)


def delete_exercise(user: User, exercise_id: int) -> None:
    exercise = ExerciseDefinition.query.filter_by(id=exercise_id, user_id=user.id).first()
    if not exercise:
        raise ValueError("Esercizio non trovato")
    db.session.delete(exercise)
    db.session.commit()


def _encode_secondary_muscles(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        tokens = [token.strip() for token in value.split(",") if token.strip()]
    else:
        tokens = [str(token).strip() for token in value if str(token).strip()]
    return ", ".join(tokens) if tokens else None


def _decode_secondary_muscles(value: str | None) -> list[str]:
    if not value:
        return []
    return [token.strip() for token in value.split(",") if token.strip()]


def _to_int(value: Any) -> int | None:
    if value in (None, "", []):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_date(value: Any):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value).date()
        except ValueError:
            return None
    return None


def _session_volume(session: WorkoutSession | None) -> float:
    if not session:
        return 0.0
    total = 0.0
    for exercise in session.exercises:
        for entry in exercise.set_entries:
            weight = entry.weight or 0
            reps = entry.repetitions or 0
            total += weight * reps
    return total


def _session_datetime(session: WorkoutSession | None) -> str | None:
    if not session:
        return None
    timestamp = session.finished_at or session.started_at
    return timestamp.isoformat() if timestamp else None


def session_payload(session: WorkoutSession) -> dict[str, Any]:
    data = {
        "id": session.id,
        "title": session.title,
        "status": session.status.value,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "finished_at": session.finished_at.isoformat() if session.finished_at else None,
        "last_active_at": session.last_active_at.isoformat(),
        "exercises": [],
        "notes": session.notes,
    }
    suggestions: dict[str, float] = {}
    if session.training_day:
        suggestions = suggested_weights(session.user, session.training_day)
    for exercise in session.exercises:
        definition = exercise.template_exercise.exercise if exercise.template_exercise else None
        data["exercises"].append(
            {
                "id": exercise.id,
                "name": exercise.name,
                "type": exercise.exercise_type.value,
                "suggested_weight": suggestions.get(exercise.name),
                "metadata": exercise_payload(definition) if definition else None,
                "sets": [
                    {
                        "id": entry.id,
                        "set_index": entry.set_index,
                        "weight": entry.weight,
                        "repetitions": entry.repetitions,
                        "duration_seconds": entry.duration_seconds,
                        "distance_meters": entry.distance_meters,
                    }
                    for entry in exercise.set_entries
                ],
            }
        )
    return data


def suggested_weights(user: User, day: TrainingDay) -> dict[str, float]:
    """Suggest weights based on the last completed session for the same day."""
    last_session = (
        WorkoutSession.query.filter_by(
            user_id=user.id, training_day_id=day.id, status=WorkoutSessionStatus.COMPLETED
        )
        .order_by(desc(WorkoutSession.finished_at))
        .first()
    )
    suggestions: dict[str, float] = {}
    if not last_session:
        return suggestions

    for exercise in last_session.exercises:
        weighted_sets = [entry for entry in exercise.set_entries if entry.weight]
        if weighted_sets:
            suggestions[exercise.name] = weighted_sets[-1].weight or 0.0
    return suggestions


def flatten_day(day: TrainingDay) -> dict[str, Any]:
    """Serialize day blueprint used for UI planning."""
    return {
        "id": day.id,
        "title": day.title,
        "position": day.position,
        "notes": day.notes,
        "exercises": [
            {
                "id": ex.id,
                "exercise_id": ex.exercise.id,
                "name": ex.exercise.name,
                "type": ex.exercise.type.value,
                "target_sets": ex.target_sets,
                "target_reps": ex.target_reps,
                "target_duration_seconds": ex.target_duration_seconds,
                "notes": ex.notes,
                "definition": exercise_payload(ex.exercise),
            }
            for ex in day.exercises
        ],
    }


def flatten_plan(plan: TrainingPlan) -> dict[str, Any]:
    return {
        "id": plan.id,
        "title": plan.title,
        "goal": plan.goal,
        "is_active": plan.is_active,
        "trainer_name": plan.trainer_name,
        "start_date": plan.start_date.isoformat() if plan.start_date else None,
        "notes": plan.notes,
        "days": [flatten_day(day) for day in plan.days],
    }


def list_plans(user: User, only_active: bool = False) -> Iterable[dict[str, Any]]:
    query = TrainingPlan.query.filter_by(user_id=user.id)
    if only_active:
        query = query.filter(TrainingPlan.is_active.is_(True))
    plans = query.order_by(desc(TrainingPlan.created_at))
    return [flatten_plan(plan) for plan in plans]


def get_plan(user: User, plan_id: int) -> TrainingPlan | None:
    return TrainingPlan.query.filter_by(id=plan_id, user_id=user.id).first()


def delete_plan(plan: TrainingPlan) -> None:
    db.session.delete(plan)
    db.session.commit()


def list_all_sessions(user: User, limit: int = 30) -> list[WorkoutSession]:
    return (
        WorkoutSession.query.filter_by(user_id=user.id)
        .order_by(desc(WorkoutSession.started_at))
        .limit(limit)
        .all()
    )


def get_session(user: User, session_id: int) -> WorkoutSession | None:
    return WorkoutSession.query.filter_by(id=session_id, user_id=user.id).first()


def update_session_meta(session: WorkoutSession, payload: dict[str, Any]) -> WorkoutSession:
    if "title" in payload and payload.get("title"):
        session.title = payload["title"]
    if "notes" in payload:
        session.notes = payload.get("notes")
    session.touch()
    db.session.commit()
    return session


def delete_session(session: WorkoutSession) -> None:
    db.session.delete(session)
    db.session.commit()


def plan_statistics(plan: TrainingPlan) -> dict[str, Any]:
    reference_date = plan.start_date or plan.created_at.date()
    if isinstance(reference_date, datetime):
        reference_date = reference_date.date()
    days_active = (datetime.utcnow().date() - reference_date).days + 1
    total_sessions = 0
    day_stats = []
    for day in plan.days:
        sessions = (
            WorkoutSession.query.filter_by(user_id=plan.user_id, training_day_id=day.id)
            .order_by(WorkoutSession.started_at.desc())
            .all()
        )
        total_sessions += len(sessions)
        last_session = sessions[0] if sessions else None
        best_volume = max((_session_volume(session) for session in sessions), default=0)
        day_stats.append(
            {
                "id": day.id,
                "title": day.title,
                "sessions_count": len(sessions),
                "last_session_at": _session_datetime(last_session),
                "best_volume": best_volume,
            }
        )
    return {
        "days_active": days_active if days_active > 0 else 0,
        "total_sessions": total_sessions,
        "day_stats": day_stats,
    }
