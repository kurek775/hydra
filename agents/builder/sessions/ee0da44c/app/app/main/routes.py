"""Main blueprint with the landing page."""
from flask import Blueprint, render_template
from flask_login import current_user

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
def index():
    """Render the landing page, showing dashboard for authenticated users."""
    return render_template("main/index.html")
