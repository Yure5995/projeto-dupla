"use client";

import { useState } from "react";
import type { GoalView } from "../goals/client";
import { Goal } from "../goals/goal";
import { Comparator } from "./comparator";

// Aba Planejar: a meta primeiro (M4-10) e o comparador depois (M4-05). O comparador refaz a conta
// sempre que a meta muda (valor, prazo, aporte).
export function PlanTab() {
  // undefined: a meta ainda está carregando; null: ainda não tem meta.
  const [goal, setGoal] = useState<GoalView | null | undefined>(undefined);
  return (
    <>
      <Goal onChange={setGoal} />
      <Comparator goal={goal} />
    </>
  );
}
