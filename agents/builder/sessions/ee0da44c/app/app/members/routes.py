"""Member CRUD routes with team ownership enforcement."""
from flask import Blueprint, render_template, redirect, url_for, flash, abort, current_app
from flask_login import login_required, current_user

from app.extensions import db
from app.models.team import Team
from app.models.member import Member
from app.members.forms import MemberForm

members_bp = Blueprint("members", __name__)


def _get_team_or_404(team_id):
    """Fetch a team owned by the current user or abort 404 to prevent enumeration."""
    team = Team.query.filter_by(id=team_id, user_id=current_user.id).first()
    if not team:
        abort(404)
    return team


def _get_member_or_404(member_id, team):
    """Fetch a member belonging to the given team or abort 404."""
    member = Member.query.filter_by(id=member_id, team_id=team.id).first()
    if not member:
        abort(404)
    return member


@members_bp.route("/team/<int:team_id>/add", methods=["GET", "POST"])
@login_required
def add_member(team_id):
    """Add a new member to a team owned by the current user."""
    team = _get_team_or_404(team_id)
    form = MemberForm()
    if form.validate_on_submit():
        member = Member(
            name=form.name.data,
            email=form.email.data,
            role=form.role.data,
            team_id=team.id,
        )
        db.session.add(member)
        db.session.commit()
        current_app.logger.info(
            "Member added", extra={"member_id": member.id, "team_id": team.id}
        )
        flash("Member added successfully.", "success")
        return redirect(url_for("teams.detail", team_id=team.id))

    return render_template("members/create.html", form=form, team=team)


@members_bp.route("/team/<int:team_id>/<int:member_id>/edit", methods=["GET", "POST"])
@login_required
def edit_member(team_id, member_id):
    """Edit an existing member in a team owned by the current user."""
    team = _get_team_or_404(team_id)
    member = _get_member_or_404(member_id, team)
    form = MemberForm(obj=member)
    if form.validate_on_submit():
        member.name = form.name.data
        member.email = form.email.data
        member.role = form.role.data
        db.session.commit()
        current_app.logger.info(
            "Member updated", extra={"member_id": member.id, "team_id": team.id}
        )
        flash("Member updated successfully.", "success")
        return redirect(url_for("teams.detail", team_id=team.id))

    return render_template("members/edit.html", form=form, team=team, member=member)


@members_bp.route("/team/<int:team_id>/<int:member_id>/delete", methods=["POST"])
@login_required
def delete_member(team_id, member_id):
    """Delete a member from a team owned by the current user."""
    team = _get_team_or_404(team_id)
    member = _get_member_or_404(member_id, team)
    current_app.logger.info(
        "Member deleted", extra={"member_id": member.id, "team_id": team.id}
    )
    db.session.delete(member)
    db.session.commit()
    flash("Member removed.", "info")
    return redirect(url_for("teams.detail", team_id=team.id))
