import logging
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError, OperationalError
from starlette.middleware.cors import CORSMiddleware

from app import auth, dictionary, statistics, training
from app.db import engine

logger = logging.getLogger("kotonoha")
app = FastAPI(
    title="KOTONOHA API",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    description="Словари и тренировки японского языка.",
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(auth.TRUSTED_ORIGINS),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
    allow_credentials=True,
)
app.mount(
    "/docs-assets", StaticFiles(directory=Path(__file__).parent / "static"), name="docs-assets"
)


@app.get("/docs", include_in_schema=False)
def swagger():
    return get_swagger_ui_html(
        openapi_url=app.openapi_url,
        title="KOTONOHA API · Swagger UI",
        swagger_js_url="/docs-assets/swagger-ui-bundle.js",
        swagger_css_url="/docs-assets/swagger-ui.css",
        swagger_favicon_url="data:,",
    )


def prevent_csrf(request: Request):
    auth.check_origin(request)


@app.get("/api/v1/health", tags=["health"])
def health():
    try:
        with engine.connect() as db:
            db.execute(text("SELECT 1"))
    except OperationalError:
        return JSONResponse({"status": "unavailable", "database": "unavailable"}, status_code=503)
    return {"status": "ok", "database": "postgresql"}


for router, tag in [
    (auth.router, "accounts"),
    (dictionary.router, "dictionary"),
    (training.router, "training"),
    (statistics.router, "statistics"),
]:
    app.include_router(router, prefix="/api/v1", tags=[tag], dependencies=[Depends(prevent_csrf)])


@app.exception_handler(IntegrityError)
async def integrity_exception(request: Request, error: IntegrityError):
    logger.warning("Integrity conflict during %s", request.method)
    return JSONResponse({"detail": "Операция конфликтует с существующими данными"}, status_code=409)


@app.exception_handler(DBAPIError)
async def db_exception(request: Request, error: DBAPIError):
    logger.error("Database failure during %s (%s)", request.method, type(error).__name__)
    return JSONResponse({"detail": "База данных временно недоступна"}, status_code=503)
