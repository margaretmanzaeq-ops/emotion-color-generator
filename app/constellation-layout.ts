export const LAYOUT_VERSION = "radial-v1";

type LayoutSpec = {
  familyCount: number;
  leafStep: number;
  radius: number;
};

export type CanonicalSlot = {
  angle: number;
  radius: number;
};

const layoutSpecs: Record<number, LayoutSpec> = {
  2: { familyCount: 4, leafStep: 6, radius: 172 },
  3: { familyCount: 9, leafStep: 5, radius: 119 },
  4: { familyCount: 7, leafStep: 6, radius: 82 },
  6: { familyCount: 3, leafStep: 8, radius: 218 },
};

function parseCode(code: string) {
  const [layerText, familyText, leafText] = code.split(".");
  return {
    layer: Number(layerText),
    family: Number(familyText),
    leaf: Number(leafText),
  };
}

function normalizedLeaf(leaf: number) {
  return leaf === 99 ? 7 : leaf;
}

function normalizeAngle(angle: number) {
  return ((angle % 360) + 360) % 360;
}

export function canonicalSlot(code: string): CanonicalSlot {
  const { layer, family, leaf } = parseCode(code);
  const spec = layoutSpecs[layer];

  if (!spec) return { angle: 0, radius: 0 };

  const familyAngle = ((family - 1) * 360) / spec.familyCount;
  const leafOffset = (normalizedLeaf(leaf) - 3) * spec.leafStep;

  return {
    angle: normalizeAngle(familyAngle + leafOffset),
    radius: spec.radius,
  };
}

export function needSlot(priority: number): CanonicalSlot {
  if (priority === 1) return { angle: 0, radius: 0 };
  if (priority === 2) return { angle: 218, radius: 43 };
  return { angle: 142, radius: 43 };
}

export function polarPoint(angle: number, radius: number) {
  const radians = (angle * Math.PI) / 180;
  return {
    x: radius * Math.sin(radians),
    y: -radius * Math.cos(radians),
  };
}

export function compareCanonicalCodes(left: string, right: string) {
  const leftSlot = canonicalSlot(left);
  const rightSlot = canonicalSlot(right);
  return leftSlot.angle - rightSlot.angle || left.localeCompare(right, "zh-Hans-CN");
}

export function layoutSignature(codes: string[]) {
  return `${LAYOUT_VERSION}:${[...codes].sort(compareCanonicalCodes).join("|")}`;
}
