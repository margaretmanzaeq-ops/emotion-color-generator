"use client";

import type { CSSProperties, ReactNode } from "react";
import type { AtmosphereMotionPreference, ResponsePhase } from "@/lib/atmosphere-ui";
import type { ConsultantPersonaId } from "@/lib/consultant-style";
import {
  companionPresenceForPhase,
  companionPresenceFrame,
  companionPresenceLabels,
  type RelationalSceneId,
} from "@/lib/relational-scene";

type StageCssProperties = CSSProperties & Record<`--${string}`, string>;

const companionSpriteByPersona: Record<ConsultantPersonaId, string> = {
  warm_close: "/characters/warm-close-presence-sprite-v1.webp",
  calm_analyst: "/characters/calm-analyst-presence-sprite-v1.webp",
  candid_partner: "/characters/candid-partner-presence-sprite-v1.webp",
  perceptive_inquirer: "/characters/perceptive-inquirer-presence-sprite-v1.webp",
};

function spritePosition(frame: number, frameCount: number) {
  return `${frameCount <= 1 ? 0 : (frame / (frameCount - 1)) * 100}% 50%`;
}

export function RelationalConversationStage({
  persona,
  personaLabel,
  phase,
  scene,
  motionPreference,
  safetyActive,
  children,
}: {
  persona: ConsultantPersonaId;
  personaLabel: string;
  phase: ResponsePhase;
  scene: RelationalSceneId;
  motionPreference: AtmosphereMotionPreference;
  safetyActive: boolean;
  children: ReactNode;
}) {
  const presence = companionPresenceForPhase(phase);
  const frameCount = 5;
  const frame = companionPresenceFrame[presence];
  const style: StageCssProperties = {
    "--companion-image": `url('${companionSpriteByPersona[persona]}')`,
    "--companion-sprite-size": `${frameCount * 100}% 100%`,
    "--companion-sprite-position": spritePosition(frame, frameCount),
  };

  return (
    <section
      className="relationalStage"
      data-scene={scene}
      data-phase={phase}
      data-presence={presence}
      data-motion={motionPreference}
      data-safety={safetyActive ? "active" : "idle"}
      style={style}
      aria-label="场景化对话空间"
    >
      <div className="relationalRoom" aria-hidden="true">
        <i className="roomPaperGrain" />
        <i className="roomWindowLight" />
        <i className="roomFloor" />
        <i className="roomPlantShadow" />
      </div>

      <aside className="companionPresence" aria-label={`${personaLabel}，${companionPresenceLabels[presence]}`}>
        <div className="companionLocalLight" aria-hidden="true" />
        <div className="companionSpriteViewport" aria-hidden="true">
          <i className="companionSprite" />
        </div>
        <div className="companionPresenceCaption">
          <span>{personaLabel}</span>
          <strong>{safetyActive ? "安全督察正在优先在场" : companionPresenceLabels[presence]}</strong>
          <small>姿态由真实回应阶段驱动；氛围观察不改变动作含义</small>
        </div>
      </aside>

      {children}
    </section>
  );
}

export function RelationalDialogue({ children }: { children: ReactNode }) {
  return <section className="relationalDialogue">{children}</section>;
}

export function RelationalUserSide({ children }: { children: ReactNode }) {
  return (
    <aside className="relationalUserSide" aria-label="用户输入与关系环境">
      <div className="relationalAmbientWindow" aria-hidden="true">
        <i className="ambientWindowWash" />
        <i className="ambientWindowPanel ambientWindowPanelOne" />
        <i className="ambientWindowPanel ambientWindowPanelTwo" />
        <i className="ambientWindowPanel ambientWindowPanelThree" />
        <i className="ambientWindowLeaves" />
        <i className="ambientWindowPresence" />
      </div>
      <div className="relationalUserContent">{children}</div>
    </aside>
  );
}
