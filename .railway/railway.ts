// Railway doesn't read this file on deploy: run `railway config apply` after changing it.
import { defineRailway, project, service, volume } from "railway/iac";

// Only the service and its volume are managed here. Variables and the domain stay in Railway.
export const partial = "fabian-os";

export default defineRailway(() => {
  const data = volume("fabian-os-volume", { region: "asia-southeast1-eqsg3a", sizeMB: 5000 });
  const app = service("fabian-os", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/api/session",
    healthcheckTimeout: 60,
    replicas: { "asia-southeast1-eqsg3a": 1 }, // same region as the volume
    volumeMounts: { "/data": data }, // without this line, applying detaches the data
  });

  return project("fabian-os", {
    variables: { managed: false },
    resources: [app, data],
  });
});
