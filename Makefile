SHELL := /bin/sh

# 前端访问端口（可通过 make start PORT=9836 覆盖）
PORT ?= 9836
# WebSocket 服务端口
WS_PORT ?= 3457

NEXT_BIN := ./node_modules/.bin/next
RUN_DIR := .run
PID_FILE := $(RUN_DIR)/share-anything.pid
LOG_FILE := $(RUN_DIR)/share-anything.log

.PHONY: help start stop restart status logs install

help:
	@echo "ShareAnything 常用命令："
	@echo "  make start              后台启动（默认端口 $(PORT)）"
	@echo "  make start PORT=9836    指定前端端口后台启动"
	@echo "  make stop               停止后台服务"
	@echo "  make restart            重启后台服务"
	@echo "  make status             查看运行状态"
	@echo "  make logs               查看实时日志"
	@echo "  make install            安装依赖"
	@echo ""
	@echo "前端地址: http://localhost:$(PORT)"
	@echo "WebSocket: ws://localhost:$(WS_PORT)"

start:
	@mkdir -p "$(RUN_DIR)"
	@if [ -f "$(PID_FILE)" ] && kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
		echo "ShareAnything 已在运行 (PID $$(cat "$(PID_FILE)"))"; \
		echo "前端地址: http://localhost:$(PORT)"; \
	else \
		if [ ! -x "$(NEXT_BIN)" ]; then \
			echo "缺少依赖，请先运行: make install"; \
			exit 1; \
		fi; \
		echo "正在后台启动 ShareAnything..."; \
		NEXT_PUBLIC_WEB_PORT=$(PORT) NEXT_PUBLIC_WS_PORT=$(WS_PORT) \
			nohup "$(NEXT_BIN)" dev --turbopack -p $(PORT) > "$(LOG_FILE)" 2>&1 & \
		echo $$! > "$(PID_FILE)"; \
		sleep 2; \
		if kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
			echo "启动成功 (PID $$(cat "$(PID_FILE)"))"; \
			echo "前端地址: http://localhost:$(PORT)"; \
			echo "WebSocket: ws://localhost:$(WS_PORT)"; \
			echo "日志文件: $(LOG_FILE)"; \
		else \
			echo "启动失败，最近日志："; \
			tail -n 30 "$(LOG_FILE)" 2>/dev/null || true; \
			rm -f "$(PID_FILE)"; \
			exit 1; \
		fi; \
	fi

stop:
	@if [ -f "$(PID_FILE)" ]; then \
		PID=$$(cat "$(PID_FILE)"); \
		echo "正在停止 ShareAnything (PID $$PID)..."; \
		pkill -TERM -P "$$PID" 2>/dev/null || true; \
		kill -TERM "$$PID" 2>/dev/null || true; \
		i=0; \
		while kill -0 "$$PID" 2>/dev/null && [ $$i -lt 5 ]; do sleep 1; i=$$((i+1)); done; \
		pkill -KILL -P "$$PID" 2>/dev/null || true; \
		kill -KILL "$$PID" 2>/dev/null || true; \
		rm -f "$(PID_FILE)"; \
		echo "已停止"; \
	else \
		echo "未找到运行中的 ShareAnything（$(PID_FILE) 不存在）"; \
	fi

restart:
	@$(MAKE) stop
	@$(MAKE) start

status:
	@if [ -f "$(PID_FILE)" ] && kill -0 "$$(cat "$(PID_FILE)")" 2>/dev/null; then \
		echo "运行中 (PID $$(cat "$(PID_FILE)"))"; \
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
