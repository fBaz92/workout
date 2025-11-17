from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import func

from ..extensions import db
from ..models import ExerciseSetEntry, SessionExercise, User, UserWeightEntry, WorkoutSession


def body_weight_series(user: User, limit: int = 90) -> list[dict[str, Any]]:
    entries = (
        UserWeightEntry.query.filter_by(user_id=user.id)
        .order_by(UserWeightEntry.recorded_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {"date": entry.recorded_at.date().isoformat(), "weight": entry.weight_kg}
        for entry in reversed(entries)
    ]


def pr_snapshots(user: User) -> list[dict[str, Any]]:
    """Return the heaviest set weight reached per exercise."""
    rows = (
        db.session.query(
            SessionExercise.name.label("exercise"),
            func.max(ExerciseSetEntry.weight).label("max_weight"),
            func.max(ExerciseSetEntry.updated_at).label("recorded_at"),
        )
        .join(ExerciseSetEntry, ExerciseSetEntry.session_exercise_id == SessionExercise.id)
        .join(WorkoutSession, WorkoutSession.id == SessionExercise.session_id)
        .filter(WorkoutSession.user_id == user.id)
        .filter(ExerciseSetEntry.weight.isnot(None))
        .group_by(SessionExercise.name)
        .order_by(SessionExercise.name)
        .all()
    )
    return [
        {
            "exercise": row.exercise,
            "max_weight": float(row.max_weight or 0),
            "recorded_at": row.recorded_at.date().isoformat() if row.recorded_at else None,
        }
        for row in rows
    ]


def volume_by_day(user: User, limit: int = 30) -> list[dict[str, Any]]:
    """Aggregated total lifted weight per day."""
    rows = (
        db.session.query(
            func.date(WorkoutSession.started_at).label("day"),
            func.sum(
                func.coalesce(ExerciseSetEntry.weight, 0)
                * func.coalesce(ExerciseSetEntry.repetitions, 0)
            ).label("total_volume"),
        )
        .join(SessionExercise, SessionExercise.session_id == WorkoutSession.id)
        .join(ExerciseSetEntry, ExerciseSetEntry.session_exercise_id == SessionExercise.id)
        .filter(WorkoutSession.user_id == user.id)
        .group_by("day")
        .order_by("day")
        .limit(limit)
        .all()
    )
    series = []
    for row in rows:
        day_value = row.day
        if isinstance(day_value, datetime) or isinstance(day_value, date):
            label = day_value.isoformat()
        else:
            label = str(day_value)
        series.append({"date": label, "volume": row.total_volume or 0})
    return series


def stats_payload(user: User) -> dict[str, Any]:
    return {
        "body_weight": body_weight_series(user),
        "prs": pr_snapshots(user),
        "volume": volume_by_day(user),
    }
