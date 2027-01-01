/** Phones and small tablets, where the stage sits on top of the text and carries the name in its corner. */
export const narrow = () => matchMedia("(max-width: 819px)").matches;
/** Share of the stage a figure leaves free there, so its caliper never runs into the name. */
export const headroom = () => (narrow() ? 0.17 : undefined);
