FROM node:24-bookworm-slim
WORKDIR /app
COPY studio/ ./studio/
COPY .claude/skills/sketch-to-3d/scripts/ ./.claude/skills/sketch-to-3d/scripts/
RUN mkdir -p /data && chown node:node /data
ENV FOOTPRINT_DATA=/data FOOTPRINT_BIND=0.0.0.0 PORT=4317
USER node
EXPOSE 4317
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:4317/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","studio/cli.mjs","start"]
