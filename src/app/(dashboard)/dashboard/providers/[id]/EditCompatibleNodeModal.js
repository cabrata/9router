"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Button, Badge, Input, Modal, Select } from "@/shared/components";

export default function EditCompatibleNodeModal({ isOpen, node, onSave, onClose, isAnthropic }) {
  const [formData, setFormData] = useState({
    name: "",
    prefix: "",
    apiType: "chat",
    chatTurnLimit: "",
    baseUrl: "https://api.openai.com/v1",
    userAgent: "",
  });
  const [saving, setSaving] = useState(false);
  const [checkKey, setCheckKey] = useState("");
  const [checkModelId, setCheckModelId] = useState("");
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const chatTurnLimit = formData.chatTurnLimit === "" ? null : Number(formData.chatTurnLimit);
  const invalidTurnLimit = !isAnthropic && formData.chatTurnLimit !== "" && (
    !/^\d+$/.test(formData.chatTurnLimit) || !Number.isSafeInteger(chatTurnLimit) || chatTurnLimit < 2
  );

  useEffect(() => {
    if (node) {
      setFormData({
        name: node.name || "",
        prefix: node.prefix || "",
        apiType: node.apiType || "chat",
        chatTurnLimit: node.chatTurnLimit == null ? "" : String(node.chatTurnLimit),
        baseUrl: node.baseUrl || (isAnthropic ? "https://api.anthropic.com/v1" : "https://api.openai.com/v1"),
        userAgent: node.userAgent || "",
      });
    }
  }, [node, isAnthropic]);

  const apiTypeOptions = [
    { value: "chat", label: "Chat Completions" },
    { value: "responses", label: "Responses API" },
  ];

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim() || invalidTurnLimit) return;
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        prefix: formData.prefix,
        baseUrl: formData.baseUrl,
        userAgent: formData.userAgent.trim() || null,
      };
      if (!isAnthropic) {
        payload.apiType = formData.apiType;
        payload.chatTurnLimit = chatTurnLimit;
      }
      await onSave(payload);
    } finally {
      setSaving(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/provider-nodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: formData.baseUrl,
          apiKey: checkKey,
          type: isAnthropic ? "anthropic-compatible" : "openai-compatible",
          modelId: checkModelId.trim() || undefined,
          userAgent: formData.userAgent.trim() || undefined,
        }),
      });
      const data = await res.json();
      setValidationResult(data.valid ? "success" : "failed");
    } catch {
      setValidationResult("failed");
    } finally {
      setValidating(false);
    }
  };

  if (!node) return null;

  return (
    <Modal isOpen={isOpen} title={`Edit ${isAnthropic ? "Anthropic" : "OpenAI"} Compatible`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Input
          label="Name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={`${isAnthropic ? "Anthropic" : "OpenAI"} Compatible (Prod)`}
          hint="Required. A friendly label for this node."
        />
        <Input
          label="Prefix"
          value={formData.prefix}
          onChange={(e) => setFormData({ ...formData, prefix: e.target.value })}
          placeholder={isAnthropic ? "ac-prod" : "oc-prod"}
          hint="Required. Used as the provider prefix for model IDs."
        />
        {!isAnthropic && (
          <Select
            label="API Type"
            options={apiTypeOptions}
            value={formData.apiType}
            onChange={(e) => setFormData({ ...formData, apiType: e.target.value })}
          />
        )}
        <Input
          label="Base URL"
          value={formData.baseUrl}
          onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
          placeholder={isAnthropic ? "https://api.anthropic.com/v1" : "https://api.openai.com/v1"}
          hint={`Use the base URL (ending in /v1) for your ${isAnthropic ? "Anthropic" : "OpenAI"}-compatible API.`}
        />
        {!isAnthropic && (
          <Input
            id="edit-compatible-chat-turn-limit"
            label="Chat turn limit (optional)"
            inputMode="numeric"
            value={formData.chatTurnLimit}
            onChange={(e) => setFormData({ ...formData, chatTurnLimit: e.target.value })}
            aria-invalid={invalidTurnLimit}
            error={invalidTurnLimit ? "Enter a whole number of at least 2, or leave blank." : undefined}
            hint="Counts model replies in history before sending, not user messages. Set 85 for a provider limit of 100 to merge older turns early. Leave blank to disable."
          />
        )}
        <Input
          label="Custom User-Agent (optional)"
          value={formData.userAgent}
          onChange={(e) => setFormData({ ...formData, userAgent: e.target.value })}
          placeholder="e.g. Claude Code, Codex, Cursor, or custom UA"
          hint="Optional. Custom User-Agent header for providers that restrict clients (e.g. claude-cli/2.1.322, codex_cli_rs/0.167.1)."
          list="edit-compatible-user-agent-presets"
        />
        <datalist id="edit-compatible-user-agent-presets">
          <option value="claude-cli/2.1.322 (external, sdk-cli)">Claude Code</option>
          <option value="codex_cli_rs/0.167.1">Codex</option>
          <option value="cursor/0.45.0">Cursor</option>
          <option value="opencode/1.18.31">OpenCode</option>
          <option value="Cline/3.0.0">Cline</option>
          <option value="Roo-Code/3.0.0">Roo</option>
          <option value="Trae/1.0.0">Trae</option>
          <option value="GitHubCopilot/1.155.0">GitHub Copilot</option>
          <option value="grok-cli/0.1.0">Grok CLI</option>
        </datalist>
        <div className="flex gap-2">
          <Input
            label="API Key (for Check)"
            type="password"
            value={checkKey}
            onChange={(e) => setCheckKey(e.target.value)}
            className="flex-1"
          />
          <div className="pt-6">
            <Button onClick={handleValidate} disabled={!checkKey || validating || !formData.baseUrl.trim()} variant="secondary">
              {validating ? "Checking..." : "Check"}
            </Button>
          </div>
        </div>
        <Input
          label="Model ID (optional)"
          value={checkModelId}
          onChange={(e) => setCheckModelId(e.target.value)}
          placeholder="e.g. my-model-id"
          hint="If provider lacks /models endpoint, enter a model ID to validate via chat/completions instead."
        />
        {validationResult && (
          <Badge variant={validationResult === "success" ? "success" : "error"}>
            {validationResult === "success" ? "Valid" : "Invalid"}
          </Badge>
        )}
        <div className="flex gap-2">
          <Button onClick={handleSubmit} fullWidth disabled={!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim() || invalidTurnLimit || saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

EditCompatibleNodeModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  node: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    prefix: PropTypes.string,
    apiType: PropTypes.string,
    chatTurnLimit: PropTypes.number,
    baseUrl: PropTypes.string,
  }),
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  isAnthropic: PropTypes.bool,
};
