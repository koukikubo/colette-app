import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StandardCode } from "@/features/standard-codes/types";
import { Pencil } from "lucide-react";

type StandardCodeListProps = {
  standardCodes: StandardCode[];
  selectedStandardCode: StandardCode | null;
  onSelect: (standardCode: StandardCode) => void;
  onEdit: (standardCode: StandardCode) => void;
};

export function StandardCodeList({
  standardCodes,
  selectedStandardCode,
  onSelect,
  onEdit,
}: StandardCodeListProps) {
  if (standardCodes.length === 0) {
    return (
      <div className="flex min-h-60 items-center justify-center p-6">
        <p className="text-muted-foreground text-sm">
          表示できる基本コードがありません。
        </p>
      </div>
    );
  }

  return (
    <ul aria-label="基本コード一覧" className="divide-y">
      {standardCodes.map((standardCode) => {
        const isSelected = selectedStandardCode?.id === standardCode.id;

        return (
          <li
            key={standardCode.id}
            className={isSelected ? "bg-muted p-3" : "p-3"}
          >
            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                aria-pressed={isSelected}
                className="text-foreground hover:bg-muted/60 focus-visible:ring-ring min-h-11 min-w-0 flex-[1_1_10rem] rounded-md px-2 py-1.5 text-left focus-visible:ring-2"
                onClick={() => onSelect(standardCode)}
              >
                <span className="text-muted-foreground block font-mono text-xs wrap-anywhere">
                  {standardCode.display_code}
                </span>
                <span className="block font-medium wrap-anywhere">
                  {standardCode.name}
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={standardCode.active ? "default" : "secondary"}>
                  {standardCode.active ? "有効" : "無効"}
                </Badge>
                <PermissionGate resource="masters">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => onEdit(standardCode)}
                  >
                    <Pencil aria-hidden="true" />
                    編集
                  </Button>
                </PermissionGate>
              </div>
            </div>
            <p className="text-muted-foreground px-2 text-xs wrap-anywhere">
              {standardCode.system_key
                ? "システム用（用途固定）"
                : (standardCode.usage_place?.name ?? "使用場所未指定")}
            </p>
            <p className="text-muted-foreground px-2 text-sm wrap-anywhere">
              {standardCode.description}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
