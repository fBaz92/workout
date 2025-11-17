from pathlib import Path
from datetime import datetime

from flask import Flask

from .config import Config
from .extensions import db, login_manager, migrate


def create_app(config_class: type[Config] = Config) -> Flask:
    app = Flask(__name__, static_folder="static", template_folder="templates")
    app.config.from_object(config_class)

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)

    register_extensions(app)
    register_blueprints(app)
    register_error_handlers(app)

    with app.app_context():
        from . import models  # noqa: F401

        db.create_all()
    
    def inject_now():
        return {"current_year": datetime.utcnow().year}

    return app


def register_extensions(app: Flask) -> None:
    db.init_app(app)
    migrate.init_app(app, db)
    login_manager.init_app(app)


def register_blueprints(app: Flask) -> None:
    from .auth.routes import auth_bp
    from .main.routes import main_bp
    from .api.routes import api_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(main_bp)
    app.register_blueprint(api_bp, url_prefix="/api")


def register_error_handlers(app: Flask) -> None:
    from flask import render_template

    @app.errorhandler(404)
    def not_found(error):  # type: ignore[override]
        return render_template("errors/404.html"), 404

    @app.errorhandler(500)
    def server_error(error):  # type: ignore[override]
        return render_template("errors/500.html"), 500
