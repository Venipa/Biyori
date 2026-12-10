import { useTranslation } from "@biyori/translations/react";
import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/mainview/components/ui/input-group";
import { appendFilterClauses, parseFilterQuery, serializeFilterQuery } from "@/mainview/lib/anime-list-filter";
import { getListFilterText, setListFilterText, useListFilterResetToken } from "@/mainview/lib/list-filter";
import { cn } from "@/mainview/lib/utils";

const LIST_FILTER_DEBOUNCE_MS = 250;

/** Live text filter for list pages (anime list, seasons); typed clauses become chips in the page header. */
export function ListFilterInput({ placeholder, className }: { placeholder: string; className?: string }) {
	const { t } = useTranslation();
	const [value, setValue] = useState("");
	const resetToken = useListFilterResetToken();

	useEffect(() => {
		if (resetToken !== 0) {
			setValue("");
		}
	}, [resetToken]);

	useEffect(() => {
		const trimmed = value.trim();
		const fromBox = parseFilterQuery(trimmed);
		if (trimmed.length === 0) {
			const current = parseFilterQuery(getListFilterText());
			setListFilterText(serializeFilterQuery({ freeText: "", clauses: current.clauses }));
			return;
		}
		if (trimmed.length === 1 && fromBox.clauses.length === 0) {
			return;
		}
		const timer = setTimeout(() => {
			const current = parseFilterQuery(getListFilterText());
			setListFilterText(serializeFilterQuery({ freeText: fromBox.freeText, clauses: appendFilterClauses(current.clauses, fromBox.clauses) }));
			if (fromBox.clauses.length > 0) {
				setValue(fromBox.freeText);
			}
		}, LIST_FILTER_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [value]);

	return (
		<InputGroup className={cn("h-7 w-56", className)}>
			<InputGroupAddon>
				<SearchIcon />
			</InputGroupAddon>
			<InputGroupInput value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} aria-label={t("list.filter")} />
		</InputGroup>
	);
}
