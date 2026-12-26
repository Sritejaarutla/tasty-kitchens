FROM node:22-slim AS client
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
RUN npm ci --ignore-scripts
COPY client client
RUN npm run build

FROM python:3.13-slim
WORKDIR /app/server
ENV APP_ENV=production HOST=0.0.0.0 PYTHONUNBUFFERED=1
COPY server/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY server .
COPY --from=client /app/client/dist /app/client/dist
RUN useradd --no-create-home app
USER app
EXPOSE 4100
CMD ["python", "-m", "app"]
