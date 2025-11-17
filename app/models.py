from __future__ import annotations

from datetime import datetime, timedelta
from enum import Enum
from typing import Optional

from flask_login import UserMixin
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db, login_manager


class TimestampMixin:
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(
        db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class ExerciseType(str, Enum):
    STAMINA = "stamina"
    BODY_WEIGHT = "body_weight"
    WEIGHTED = "weighted"


class User(UserMixin, TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False)
    full_name = db.Column(db.String(255), nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)

    plans = db.relationship("TrainingPlan", backref="user", lazy=True)
    workout_sessions = db.relationship("WorkoutSession", backref="user", lazy=True)
    weight_entries = db.relationship(
        "UserWeightEntry", backref="user", order_by="UserWeightEntry.recorded_at"
    )

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)


@login_manager.user_loader
def load_user(user_id: str) -> Optional[User]:
    return User.query.get(int(user_id))


class ExerciseDefinition(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    name = db.Column(db.String(255), nullable=False)
    type = db.Column(db.Enum(ExerciseType), nullable=False)
    default_description = db.Column(db.Text)
    video_url = db.Column(db.String(512))
    primary_muscle = db.Column(db.String(128))
    secondary_muscles = db.Column(db.Text)
    equipment = db.Column(db.String(128))
    difficulty = db.Column(db.String(64))
    default_rest_seconds = db.Column(db.Integer)
    default_sets = db.Column(db.Integer)
    default_reps = db.Column(db.Integer)

    __table_args__ = (
        db.UniqueConstraint("user_id", "name", name="uq_user_exercise_name"),
    )


class TrainingPlan(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    title = db.Column(db.String(255), nullable=False)
    goal = db.Column(db.Text)
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    trainer_name = db.Column(db.String(255))
    start_date = db.Column(db.Date)
    notes = db.Column(db.Text)

    days = db.relationship(
        "TrainingDay",
        backref="plan",
        cascade="all, delete-orphan",
        order_by="TrainingDay.position",
    )


class TrainingDay(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    plan_id = db.Column(db.Integer, db.ForeignKey("training_plan.id"), nullable=False)
    title = db.Column(db.String(255), nullable=False)
    position = db.Column(db.Integer, default=0)
    notes = db.Column(db.Text)

    exercises = db.relationship(
        "DayExercise",
        backref="day",
        cascade="all, delete-orphan",
        order_by="DayExercise.position",
    )


class DayExercise(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    day_id = db.Column(db.Integer, db.ForeignKey("training_day.id"), nullable=False)
    exercise_id = db.Column(
        db.Integer, db.ForeignKey("exercise_definition.id"), nullable=False
    )
    position = db.Column(db.Integer, default=0)
    target_sets = db.Column(db.Integer, default=3)
    target_reps = db.Column(db.Integer)
    target_duration_seconds = db.Column(db.Integer)
    notes = db.Column(db.Text)

    exercise = db.relationship("ExerciseDefinition")


class WorkoutSessionStatus(str, Enum):
    DRAFT = "draft"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


class WorkoutSession(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    plan_id = db.Column(db.Integer, db.ForeignKey("training_plan.id"))
    training_day_id = db.Column(db.Integer, db.ForeignKey("training_day.id"))
    title = db.Column(db.String(255))
    started_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    finished_at = db.Column(db.DateTime)
    last_active_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    status = db.Column(
        db.Enum(WorkoutSessionStatus),
        default=WorkoutSessionStatus.DRAFT,
        nullable=False,
    )
    notes = db.Column(db.Text)

    training_day = db.relationship("TrainingDay")
    exercises = db.relationship(
        "SessionExercise",
        backref="session",
        cascade="all, delete-orphan",
        order_by="SessionExercise.position",
    )

    def touch(self) -> None:
        self.last_active_at = datetime.utcnow()

    def mark_complete(self) -> None:
        self.status = WorkoutSessionStatus.COMPLETED
        self.finished_at = datetime.utcnow()
        self.touch()

    def is_active(self, max_hours: int) -> bool:
        if self.status == WorkoutSessionStatus.COMPLETED:
            return False
        cutoff = datetime.utcnow() - timedelta(hours=max_hours)
        return self.last_active_at >= cutoff


class SessionExercise(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(
        db.Integer, db.ForeignKey("workout_session.id"), nullable=False
    )
    template_exercise_id = db.Column(db.Integer, db.ForeignKey("day_exercise.id"))
    exercise_type = db.Column(db.Enum(ExerciseType), nullable=False)
    name = db.Column(db.String(255), nullable=False)
    position = db.Column(db.Integer, default=0)

    template_exercise = db.relationship("DayExercise", foreign_keys=[template_exercise_id])
    set_entries = db.relationship(
        "ExerciseSetEntry",
        backref="session_exercise",
        cascade="all, delete-orphan",
        order_by="ExerciseSetEntry.set_index",
    )


class ExerciseSetEntry(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    session_exercise_id = db.Column(
        db.Integer, db.ForeignKey("session_exercise.id"), nullable=False
    )
    set_index = db.Column(db.Integer, default=1)
    weight = db.Column(db.Float)
    repetitions = db.Column(db.Integer)
    duration_seconds = db.Column(db.Integer)
    distance_meters = db.Column(db.Float)


class UserWeightEntry(TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    recorded_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    weight_kg = db.Column(db.Float, nullable=False)
