import uvicorn
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from .core.rate_limit import limiter

from app.routers import auth, lab, templates, membership, reports, intake, user, testdictionary, adminui
from .core.config import settings


app = FastAPI(
    title=settings.PROJECT_NAME,
    description=settings.DESCRIPTION,
    version=settings.VERSION,
    docs_url=settings.DOCS_URL if settings.DEBUG else None,
    redoc_url=settings.REDOC_URL if settings.DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# 🛡️ SECURITY: Register Rate Limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ==========================================
# 2. GLOBAL EXCEPTION HANDLER
# ==========================================
@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    """
    Prevents raw database errors from being sent to the client.
    Logs the error internally for the developer.
    """
    print(f"Database Error: {exc}") # Replace with proper logging (e.g., structlog)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal database error occurred. Please contact support."},
    )


# ==========================================
# 3. REGISTER ROUTERS
# ==========================================
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}", tags=["Authentication"])
app.include_router(lab.router, prefix=f"{settings.API_V1_STR}", tags=["Laboratories"])
app.include_router(templates.router, prefix=f"{settings.API_V1_STR}", tags=["Templates"])
app.include_router(testdictionary.router, prefix=f"{settings.API_V1_STR}", tags=["Test Dictionary"])
app.include_router(intake.router, prefix=f"{settings.API_V1_STR}",  tags=["Intakes & Orders"])
app.include_router(reports.router, prefix=f"{settings.API_V1_STR}", tags=["Reports"])
# app.include_router(membership.router, prefix=f"{settings.API_V1_STR}", tags=["Staff Management"])
app.include_router(user.router,  prefix=f"{settings.API_V1_STR}", tags=["Users"])
# app.include_router(adminui.router, tags=["Admin UI"])

# ==========================================
# 4. HEALTH CHECK (For Load Balancers/Cloud)
# ==========================================
@app.get("/health", status_code=status.HTTP_200_OK)
async def health_check():
    return {"status": "healthy", "service": "lab-management-api"}

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=settings.DEBUG)