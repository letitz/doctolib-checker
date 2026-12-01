.PHONY: help install typecheck lint test check all clean

# doctolib-checker Makefile

## help: show this help
help:
	@echo "Targets:"
	@echo "  install     Install dev dependencies (npm install)"
	@echo "  typecheck   Run TypeScript type checking (no emit)"
	@echo "  lint        Run ESLint on src and test"
	@echo "  test        Run the test suite (Node built-in runner)"
	@echo "  all         Run typecheck, lint, and test"
	@echo "  clean       Remove node_modules and node artifacts"

## install: install dependencies
install:
	npm install

## typecheck: type-check without emitting
typecheck:
	npm run typecheck

## lint: lint source and tests
lint:
	npm run lint

## test: run tests
test:
	npm test

## check: run a single live check (requires DOCTOLIB_PRACTICE_ID)
check:
	npm run check

## all: run typecheck, lint, and test
all: typecheck lint test

## clean: remove installed deps
clean:
	rm -rf node_modules dist