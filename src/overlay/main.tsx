import { createRoot } from "react-dom/client";
import "../styles/app.css";
import { OverlayWindow } from "./OverlayWindow";

createRoot(document.getElementById("root")!).render(<OverlayWindow />);
