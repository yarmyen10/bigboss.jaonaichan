export const baht = (n: number) => `${n < 0 ? "−" : ""}฿${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
