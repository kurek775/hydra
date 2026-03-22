"""User model with bcrypt password hashing."""
from datetime import datetime, timezone

import bcrypt
from flask_login import UserMixin

from app.extensions import db


class User(UserMixin, db.Model):
    """Application user with hashed password authentication."""

    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False, index=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(128), nullable=False)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    teams = db.relationship("Team", backref="owner", lazy="dynamic", cascade="all, delete-orphan")

    def set_password(self, password):
        """Hash and store the user's password using bcrypt with 12 rounds."""
        salt = bcrypt.gensalt(rounds=12)
        self.password_hash = bcrypt.hashpw(
            password.encode("utf-8"), salt
        ).decode("utf-8")

    def check_password(self, password):
        """Verify a plaintext password against the stored bcrypt hash."""
        return bcrypt.checkpw(
            password.encode("utf-8"),
            self.password_hash.encode("utf-8"),
        )

    def __repr__(self):
        """Return string representation of User."""
        return f"<User {self.username}>"
