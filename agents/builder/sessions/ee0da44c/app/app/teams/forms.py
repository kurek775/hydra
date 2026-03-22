"""Team management forms with CSRF protection."""
from flask_wtf import FlaskForm
from wtforms import StringField, TextAreaField, SubmitField
from wtforms.validators import DataRequired, Length


class TeamForm(FlaskForm):
    """Form for creating and editing teams."""

    name = StringField(
        "Team Name",
        validators=[DataRequired(), Length(min=1, max=120)],
    )
    description = TextAreaField(
        "Description",
        validators=[Length(max=500)],
    )
    submit = SubmitField("Save")
