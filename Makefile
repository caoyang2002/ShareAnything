SHELL := /bin/sh

# 前端访问端口（可通过 make dev PORT=9836 / make run PORT=9836 覆盖）
PORT ?= 9836
# WebSocket 服务端口
WS_PORT ?= 3457

NEXT_BIN := ./node_modules/.bin/next
RUN_DIR := .run
PID_FILE := $(RUN_DIR)/share-anything.pid
LOG_FILE := $(RUN_DIR)/share-anything.log
MODE_FILE := $(RUN_DIR)/share-anything.mode

.PHONY: help dev start run build stop restart status logs install check-stopped start-service

help:
	@echo "ShareAnything 常用命令："
	@echo "  make dev               后台启动开发环境（默认端口 $(PORT)）"
	@echo "  make run               构建并后台启动生产环境（默认端口 $(PORT)）"
	@echo "  make dev PORT=9836     指定前端端口启动开发环境"
	@echo "  make run PORT=9836     指定前端端口启动生产环境"
	@echo "  make build             仅构建生产环境"
	@echo "  make stop              停止后台服务"
	@echo "  make restart           按当前模式重启"
	@echo "  make status            查看运行状态"
	@echo "  make logs              查看实时日志"
	@echo "  make install           安装依赖"
	@echo ""
	@echo "前端地址: http://localhost:$(PORT)"
	@echo "WebSocket: ws://localhost:$(WS_PORT)"

# 开发环境
dev:
	@$(MAKE) --no-print-directory start-service MODE=dev

# 兼容旧命令
start: dev

# 生产环境：先构建，再启动 standalone 服务
run: check-stopped build
	@$(MAKE) --no-print-directory start-service MODE=prod

build:
	@if [ ! -x "$(NEXT_BIN)" ]; then \
		echo "缺少依赖，请先运行: make install"; \
		exit 1; \
	fi
	@echo "正在构建生产环境..."
	NEXT_PUBLIC_WEB_PORT=$(PORT) NEXT_PUBLIC_WS_PORT=$(WS_PORT) \
		$(NEXT_BIN) build --turbopack
	@rm -rf .next/standalone/.next/static .next/standalone/public
	@mkdir -p .next/standalone/.next
	@cp -R .next/static .next/standalone/.next/static
	@cp -R public .next/standalone/public
	@echo "构建完成"

check-stopped:
	@if [ -f "$(PID_FILE)" ] && kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
		echo "已有服务在运行 (PID $$(cat "$(PID_FILE)"))，请先运行: make stop"; \
		exit 1; \
	fi

start-service:
	@mkdir -p "$(RUN_DIR)"
	@if [ -f "$(PID_FILE)" ] && kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
		echo "ShareAnything 已在运行 (PID $$(cat "$(PID_FILE)"))"; \
		echo "当前模式: $$(cat "$(MODE_FILE)" 2>/dev/null || echo unknown)"; \
		echo "前端地址: http://localhost:$(PORT)"; \
	else \
		if [ "$(MODE)" = "dev" ]; then \
			if [ ! -x "$(NEXT_BIN)" ]; then echo "缺少依赖，请先运行: make install"; exit 1; fi; \
			echo "正在后台启动开发环境..."; \
			nohup env NEXT_PUBLIC_WEB_PORT=$(PORT) NEXT_PUBLIC_WS_PORT=$(WS_PORT) \
				"$(NEXT_BIN)" dev --turbopack -p $(PORT) > "$(LOG_FILE)" 2>&1 & \
		else \
			if [ ! -f ".next/standalone/server.js" ]; then echo "缺少构建产物，请先运行: make build"; exit 1; fi; \
			echo "正在后台启动生产环境..."; \
			nohup env NODE_ENV=production PORT=$(PORT) HOSTNAME=0.0.0.0 \
				NEXT_PUBLIC_WEB_PORT=$(PORT) NEXT_PUBLIC_WS_PORT=$(WS_PORT) \
				node .next/standalone/server.js > "$(LOG_FILE)" 2>&1 & \
		fi; \
		echo $$! > "$(PID_FILE)"; \
		echo "$(MODE)" > "$(MODE_FILE)"; \
		sleep 2; \
		if kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
			echo "启动成功 ($$(cat "$(MODE_FILE)") 模式, PID $$(cat "$(PID_FILE)"))"; \
			echo "前端地址: http://localhost:$(PORT)"; \
			echo "WebSocket: ws://localhost:$(WS_PORT)"; \
			echo "日志文件: $(LOG_FILE)"; \
		else \
			echo "启动失败，最近日志："; \
			tail -n 30 "$(LOG_FILE)" 2>/dev/null || true; \
			rm -f "$(PID_FILE)" "$(MODE_FILE)"; \
			exit 1; \
		fi; \
	fi

stop:
	@if [ -f "$(PID_FILE)" ]; then \
		PID=$$(cat "$(PID_FILE)"); \
		echo "正在停止 ShareAnything ($$(cat "$(MODE_FILE)" 2>/dev/null || echo unknown) 模式, PID $$PID)..."; \
		pkill -TERM -P "$$PID" 2>/dev/null || true; \
		kill -TERM "$$PID" 2>/dev/null || true; \
		i=0; \
		while kill -0 "$$PID" 2>/dev/null && [ $$i -lt 5 ]; do sleep 1; i=$$((i+1)); done; \
		pkill -KILL -P "$$PID" 2>/dev/null || true; \
		kill -KILL "$$PID" 2>/dev/null || true; \
		rm -f "$(PID_FILE)" "$(MODE_FILE)"; \
		echo "已停止"; \
	else \
		echo "未找到运行中的 ShareAnything（$(PID_FILE) 不存在）"; \
	fi

restart:
	@mode=$$(cat "$(MODE_FILE)" 2>/dev/null || echo dev); \
	$(MAKE) --no-print-directory stop; \
	if [ "$$mode" = "prod" ]; then \
		$(MAKE) --no-print-directory run; \
	else \
		$(MAKE) --no-print-directory dev; \
	fi

status:
	@if [ -f "$(PID_FILE)" ] && kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
		echo "运行中 ($$(cat "$(MODE_FILE)" 2>/dev/null || echo unknown) 模式, PID $$(cat "$(PID_FILE)"))"; \
		echo "前端地址: http://localhost:$(PORT)"; \
		echo "WebSocket: ws://localhost:$(WS_PORT)"; \
	else \
		echo "未运行"; \
	fi

logs:
	@if [ -f "$(LOG_FILE)" ]; then \
		tail -f "$(LOG_FILE)"; \
	else \
		echo "日志文件不存在: $(LOG_FILE)"; \
	fi

install:
	pnpm install
