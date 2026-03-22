"""Member management forms with CSRF protection."""
from flask_wtf import FlaskForm
from wtforms import StringField, SubmitField
from wtforms.validators import DataRequired, Email, Length


class MemberForm(FlaskForm):
    """Form for creating and editing team members."""

    name = StringField(
        "Name",
        validators=[DataRequired(), Length(min=1, max=120)],
    )
    email = StringField(
        "Email",
        validators=[DataRequired(), Email(), Length(max=120)],
    )
    role = StringField(
        "Role",
        validators=[DataRequired(), Length(min=1, max=80)],
    )
    submit = SubmitField("Save")
