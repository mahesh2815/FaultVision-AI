
from __future__ import annotations

import json
import logging
import os
import re

import httpx
from openai import AsyncOpenAI


logger = logging.getLogger(__name__)


SYSTEM_PROMPT = """
You are FaultVision AI, an industrial condition-monitoring assistant.
Explain supplied sensor analysis and ML results.
Use only supplied evidence. Never invent sensor readings, predictions,
accuracy values, or confirmed root causes.
Distinguish observed measurements from possible causes.
Give practical inspection and maintenance recommendations.
Mention uncertainty and limitations.
Do not claim repairs have been performed.
This is decision support, not a replacement for qualified engineering judgement.
"""


def _settings() -> dict:
    return {
        "primary": os.getenv("LLM_PRIMARY_PROVIDER", "openai").strip().lower(),
        "fallback": os.getenv("LLM_FALLBACK_PROVIDER", "ollama").strip().lower(),
        "openai_model": os.getenv("OPENAI_MODEL", "gpt-4.1-mini").strip(),
        "ollama_model": os.getenv("OLLAMA_MODEL", "llama3.2").strip(),
        "ollama_url": os.getenv(
            "OLLAMA_BASE_URL", "http://127.0.0.1:11434"
        ).rstrip("/"),
        "timeout": float(os.getenv("LLM_TIMEOUT_SECONDS", "25")),
    }


def _safe_error(exc: Exception) -> str:
    """Return useful error details without exposing credentials."""
    message = str(exc)

    # Redact common API-key and bearer-token formats.
    message = re.sub(
        r"sk-[A-Za-z0-9_-]+",
        "[REDACTED_API_KEY]",
        message,
    )
    message = re.sub(
        r"Bearer\s+\S+",
        "Bearer [REDACTED]",
        message,
        flags=re.IGNORECASE,
    )

    return f"{type(exc).__name__}: {message[:500]}"


async def _openai_answer(payload: dict, config: dict) -> str:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()

    if not api_key or api_key == "YOUR_NEW_OPENAI_API_KEY":
        raise RuntimeError("OPENAI_API_KEY is missing or is a placeholder")

    async with AsyncOpenAI(
        api_key=api_key,
        timeout=config["timeout"],
        max_retries=0,
    ) as client:
        response = await client.responses.create(
            model=config["openai_model"],
            instructions=SYSTEM_PROMPT,
            input=json.dumps(payload, ensure_ascii=False),
            max_output_tokens=1200,
            store=False,
        )

    answer = (response.output_text or "").strip()

    if not answer:
        raise RuntimeError("OpenAI returned an empty response")

    return answer


async def _ollama_answer(payload: dict, config: dict) -> str:
    async with httpx.AsyncClient(timeout=config["timeout"]) as client:
        response = await client.post(
            f'{config["ollama_url"]}/api/chat',
            json={
                "model": config["ollama_model"],
                "stream": False,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {
                        "role": "user",
                        "content": json.dumps(payload, ensure_ascii=False),
                    },
                ],
            },
        )

        response.raise_for_status()
        data = response.json()

    answer = data.get("message", {}).get("content", "").strip()

    if not answer:
        raise RuntimeError("Ollama returned an empty response")

    return answer


async def generate_explanation(payload: dict) -> dict:
    config = _settings()

    providers = list(
        dict.fromkeys([config["primary"], config["fallback"]])
    )
    errors = []

    for provider in providers:
        try:
            if provider == "openai":
                answer = await _openai_answer(payload, config)
                model = config["openai_model"]

            elif provider == "ollama":
                answer = await _ollama_answer(payload, config)
                model = config["ollama_model"]

            else:
                error = f"{provider}: unsupported provider"
                errors.append(error)
                logger.error("FaultVision LLM configuration error: %s", error)
                continue

            logger.info(
                "FaultVision LLM request succeeded: provider=%s model=%s",
                provider,
                model,
            )

            return {
                "answer": answer,
                "provider": provider,
                "model": model,
            }

        except Exception as exc:
            error_detail = _safe_error(exc)
            errors.append(f"{provider}: {error_detail}")

            logger.warning(
                "FaultVision LLM provider failed: %s; trying fallback if available",
                f"{provider}: {error_detail}",
            )

    error_summary = "All LLM providers failed: " + " | ".join(errors)
    logger.error("%s", error_summary)
    raise RuntimeError(error_summary)
