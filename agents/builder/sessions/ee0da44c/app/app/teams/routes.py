"""Team CRUD routes with ownership enforcement."""
from flask import Blueprint, render_template, redirect, url_for, flash, abort, current_app
from flask_login import login_required, current_user

from app.extensions import db
from app.models.team import Team
from app.models.member import Member
from app.teams.forms import TeamForm

teams_bp = Blueprint("teams", __name__)


def _get_team_or_404(team_id):
    """Fetch a team owned by the current user or abort with 404 to prevent enumeration."""
    team = Team.query.filter_by(id=team_id, user_id=current_user.id).first()
    if not team:
        abort(404)
    return team


@teams_bp.route("/")
@login_required
def list_teams():
    """List all teams owned by the current user."""
    teams = Team.query.filter_by(user_id=current_user.id).order_by(Team.created_at.desc()).all()
    return render_template("teams/list.html", teams=teams)


@teams_bp.route("/create", methods=["GET", "POST"])
@login_required
def create_team():
    """Create a new team for the current user."""
    form = TeamForm()
    if form.validate_on_submit():
        team = Team(
            name=form.name.data,
            description=form.description.data,
            user_id=current_user.id,
        )
        db.session.add(team)
        db.session.commit()
        current_app.logger.info("Team created", extra={"team_id": team.id, "user_id": current_user.id})
        flash("Team created successfully.", "success")
        return redirect(url_for("teams.detail", team_id=team.id))

    return render_template("teams/create.html", form=form)


@teams_bp.route("/<int:team_id>")
@login_required
def detail(team_id):
    """Show team details and its members."""
    team = _get_team_or_404(team_id)
    members = team.members.order_by(Member.created_at.desc()).all()
    return render_template("teams/detail.html", team=team, members=members)


@teams_bp.route("/<int:team_id>/edit", methods=["GET", "POST"])
@login_required
def edit_team(team_id):
    """Edit an existing team owned by the current user."""
    team = _get_team_or_404(team_id)
    form = TeamForm(obj=team)
    if form.validate_on_submit():
        team.name = form.name.data
        team.description = form.description.data
        db.session.commit()
        current_app.logger.info("Team updated", extra={"team_id": team.id})
        flash("Team updated successfully.", "success")
        return redirect(url_for("teams.detail", team_id=team.id))

    return render_template("teams/edit.html", form=form, team=team)


@teams_bp.route("/<int:team_id>/delete", methods=["POST"])
@login_required
def delete_team(team_id):
    """Delete a team and all its members (cascade)."""
    team = _get_team_or_404(team_id)
    current_app.logger.info("Team deleted", extra={"team_id": team.id, "user_id": current_user.id})
    db.session.delete(team)
    db.session.commit()
    flash("Team deleted.", "info")
    return redirect(url_for("teams.list_teams"))
