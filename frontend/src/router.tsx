import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import Dashboard from "./pages/Dashboard";
import Investigations from "./pages/Investigations";
import InvestigationDetail from "./pages/InvestigationDetail";
import Findings from "./pages/Findings";
import FindingDetail from "./pages/FindingDetail";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "investigations", element: <Investigations /> },
      { path: "investigations/:id", element: <InvestigationDetail /> },
      { path: "findings", element: <Findings /> },
      { path: "findings/:externalKey", element: <FindingDetail /> },
      { path: "listings", element: <Findings /> },
      { path: "listings/:externalKey", element: <FindingDetail /> },
    ],
  },
]);

export default function Router() {
  return <RouterProvider router={router} />;
}
