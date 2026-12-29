# Build context: services/ai-document-service
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /service
# The local (AWS_LIVE=no) libraries are included by default so one image serves both
# pipelines and the deployer only flips AWS_LIVE. Build with --build-arg INSTALL_LOCAL=no for a
# smaller AWS-only image; the service then starts normally and refuses local extractions.
ARG INSTALL_LOCAL=yes
COPY requirements.txt requirements-local.txt ./
# The OCR package depends on the full OpenCV, which needs GUI system libraries this slim image
# lacks. The headless build has the same cv2 module without them, so it replaces it (this
# swap was checked on Windows; the image itself has not been built yet).
RUN pip install --no-cache-dir -r requirements.txt \
    && if [ "$INSTALL_LOCAL" = "yes" ]; then \
         pip install --no-cache-dir -r requirements-local.txt \
         && pip uninstall -y opencv-python \
         && pip install --no-cache-dir --no-deps --force-reinstall opencv-python-headless==5.1.0.95; \
       fi
COPY app app
RUN useradd --system --uid 10001 service
USER service
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
