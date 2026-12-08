import { ArrowLeft } from "lucide-react";
import { Button } from "./ui/button";

/** Narrow screens show one column: this returns to the call list. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return <Button variant="ghost" size="s" iconStart={<ArrowLeft />} onClick={onClick} className="bp-200:hidden">Звонки</Button>;
}
