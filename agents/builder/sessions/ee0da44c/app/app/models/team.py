"""Team model owned by a user."""
from datetime import datetime, timezone

from app.extensions import db


class Team(db.Model):
    """A team owned by a specific user, containing members."""

    __tablename__ = "teams"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=True, default="")
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    members = db.relationship(
        "Member", backref="team", lazy="dynamic", cascade="all, delete-orphan"
    )

    def __repr__(self):
        """Return string representation of Team."""
        return f"<Team {self.name}>"
