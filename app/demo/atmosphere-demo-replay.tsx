"use client";

import { useState, type CSSProperties } from "react";

type ReplayStep = {
  turn: number;
  title: string;
  code: string | null;
  label: string;
  hex: string;
  relation: string;
  evidence: string;
  field: { motion: number; density: number; aperture: number };
};

type ReplayStyle = CSSProperties & Record<`--replay-${string}`, string>;

export function AtmosphereDemoReplay({ steps }: { steps: readonly ReplayStep[] }) {
  const [index, setIndex] = useState(0);
  const step = steps[index] ?? steps[0];
  const style: ReplayStyle = {
    "--replay-color": step.hex,
    "--replay-motion": step.field.motion.toFixed(2),
    "--replay-density": step.field.density.toFixed(2),
    "--replay-aperture": step.field.aperture.toFixed(2),
  };
  return (
    <div className="demoAtmosphereReplay" style={style}>
      <div className="demoAtmosphereField" aria-hidden="true"><i /><i /><i /></div>
      <div className="demoAtmosphereContent">
        <div className="demoAtmosphereControls" role="group" aria-label="选择固定氛围回放轮次">
          {steps.map((item, itemIndex) => (
            <button className={itemIndex === index ? "active" : ""} type="button" onClick={() => setIndex(itemIndex)} key={item.turn}>
              {item.turn === 0 ? "初始" : `第 ${item.turn} 轮`}
            </button>
          ))}
        </div>
        <article>
          <span>FIXED REPLAY · 非实时观察</span>
          <h3>{step.title}</h3>
          <p>“{step.evidence}”</p>
          <dl>
            <div><dt>环境观察</dt><dd>{step.label}</dd></div>
            <div><dt>固定编码</dt><dd>{step.code ?? "—"}</dd></div>
            <div><dt>变化关系</dt><dd>{step.relation}</dd></div>
            <div><dt>空间开合</dt><dd>{Math.round(step.field.aperture * 100)}%</dd></div>
          </dl>
        </article>
      </div>
    </div>
  );
}
