import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StandardListCode } from "@/features/standard-codes/types";
import { Pencil } from "lucide-react";

type StandardListCodeListProps = {
  standardListCodes: StandardListCode[];
  onEdit: (standardListCode: StandardListCode) => void;
};

export function StandardListCodeList({
  standardListCodes,
  onEdit,
}: StandardListCodeListProps) {
  if (standardListCodes.length === 0) {
    return (
      <div className="flex min-h-60 items-center justify-center p-6">
        <p className="text-muted-foreground text-sm">
          表示できる選択肢コードがありません。
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y">
      {standardListCodes.map((standardListCode) => (
        <li key={standardListCode.id} className="p-3">
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-[1_1_10rem] px-2 py-1.5">
              <span className="text-muted-foreground block font-mono text-xs wrap-anywhere">
                {standardListCode.display_code}
              </span>
              <span className="block font-medium wrap-anywhere">
                {standardListCode.label}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={standardListCode.active ? "default" : "secondary"}
              >
                {standardListCode.active ? "有効" : "無効"}
              </Badge>
              <PermissionGate resource="masters">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => onEdit(standardListCode)}
                >
                  <Pencil aria-hidden="true" />
                  編集
                </Button>
              </PermissionGate>
            </div>
          </div>
          <p className="text-muted-foreground px-2 text-sm wrap-anywhere">
            {standardListCode.description}
          </p>
        </li>
      ))}
    </ul>
  );
}
