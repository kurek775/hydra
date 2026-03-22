"""Application factory for the Team Manager Flask app."""
import logging
import sys

from flask import Flask, jsonify
from pythonjsonlogger import json as json_logger

from config import Config
from app.extensions import db, login_manager, csrf


def create_app(config_class=Config):
    """Create and configure the Flask application using the factory pattern."""
    app = Flask(__name__)
    app.config.from_object(config_class)

    _init_logging(app)
    _init_extensions(app)
    _register_blueprints(app)
    _register_error_handlers(app)
    _register_security_headers(app)
    _init_database(app)

    return app


def _init_logging(app):
    """Configure structured JSON logging to stdout."""
    handler = logging.StreamHandler(sys.stdout)
    formatter = json_logger.JsonFormatter(
        fmt="%(asctime)s %(levelname)s %(name)s %(message)s",
        rename_fields={"asctime": "timestamp", "levelname": "level"},
    )
    handler.setFormatter(formatter)
    app.logger.handlers.clear()
    app.logger.addHandler(handler)
    app.logger.setLevel(logging.INFO)


def _init_extensions(app):
    """Initialize Flask extensions with the app instance."""
    db.init_app(app)
    login_manager.init_app(app)
    csrf.init_app(app)


def _register_blueprints(app):
    """Register all application blueprints."""
    from app.main.routes import main_bp
    from app.auth.routes import auth_bp
    from app.teams.routes import teams_bp
    from app.members.routes import members_bp

    app.register_blueprint(main_bp)
    app.register_blueprint(auth_bp, url_prefix="/auth")
    app.register_blueprint(teams_bp, url_prefix="/teams")
    app.register_blueprint(members_bp, url_prefix="/members")


def _register_error_handlers(app):
    """Register custom error handlers that return JSON or HTML with message field."""
    @app.errorhandler(404)
    def not_found(error):
        """Handle 404 errors."""
        return jsonify({"message": "Resource not found"}), 404

    @app.errorhandler(500)
    def internal_error(error):
        """Handle 500 errors."""
        app.logger.error("Internal server error", extra={"error": str(error)})
        return jsonify({"message": "Internal server error"}), 500

    @app.route("/health")
    def health():
        """Health check endpoint returns 200 with status ok."""
        return jsonify({"status": "ok"}), 200


def _register_security_headers(app):
    """Add security headers to every response."""
    @app.after_request
    def set_security_headers(response):
        """Inject security headers into all HTTP responses."""
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "style-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'; "
            "script-src 'self'; "
            "img-src 'self' data:; "
            "font-src 'self' https://cdn.jsdelivr.net; "
            "frame-ancestors 'none'"
        )
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        return response


def _init_database(app):
    """Create database tables if they do not exist."""
    with app.app_context():
        from app.models import user, team, member  # noqa: F401
        db.create_all()
