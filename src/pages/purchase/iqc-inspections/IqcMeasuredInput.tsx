import React, { useEffect, useState } from "react";
import { Input } from "antd";

export interface MeasuredInputProps {
  rollNo: string;
  itemCode: string;
  initialValue: string | null;
  isReadOnly: boolean;
  onChange: (rollNo: string, itemCode: string, value: string) => void;
  ariaLabel: string;
  isText?: boolean;
}

const MeasuredInput = React.memo(({
  rollNo,
  itemCode,
  initialValue,
  isReadOnly,
  onChange,
  isText,
  ariaLabel,
}: MeasuredInputProps) => {
  const [value, setValue] = useState(initialValue || "");

  useEffect(() => {
    setValue(initialValue || "");
  }, [initialValue]);

  const handleBlur = () => {
    if (value !== (initialValue || "")) onChange(rollNo, itemCode, value);
  };

  return (
    <Input
      id={`iqc_input_${rollNo}_${itemCode}`}
      aria-label={ariaLabel}
      placeholder="實測值"
      size="small"
      value={value}
      disabled={isReadOnly}
      className={`${isText ? "w-full min-w-[180px] text-left px-2" : "w-32 text-left pl-2"} focus:ring-2 focus:ring-blue-400 focus:outline-none rounded`}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={handleBlur}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
});

MeasuredInput.displayName = "MeasuredInput";

export default MeasuredInput;
