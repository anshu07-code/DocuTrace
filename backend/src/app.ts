import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";

import { config } from "./config";
import { errorHandler,notFoundHandler } from "./middleware/error.middleware";
import { requestContext, requestLogger } from "./middleware/request.middleware";
import { healthRouter } from "./routes/health.routes";
import { metricsRouter } from "./routes/metrics.routes";
import { authRouter } from "./routes/auth.routes";
import { organizationRouter } from "./routes/organization.routes";
import { invitationRouter } from "./routes/invitation.routes";
import { adminRouter } from "./routes/admin.routes";
import { searchRouter } from "./routes/search.routes";
import { chatRouter } from "./routes/chat.routes";
import { conversationRouter } from "./routes/conversation.routes";
import { analyticsRouter } from "./routes/analytics.routes";
import { auditLogRouter } from "./routes/audit-log.routes";

export function createApp() {
    const app = express();

    app.disable("x-powered-by");

    if(config.isProduction) {
        app.set("trust proxy", 1);
    }

    app.use(requestContext);
    app.use(requestLogger);

    app.use(helmet());

    app.use(cors({
        origin:config.corsOrigin,
        credentials:true,
    }));

    app.use(express.json({limit:"1mb"}));
    app.use(express.urlencoded({extended:false,limit:"1mb"}));

    app.use(cookieParser());
    app.use("/health", healthRouter);
    app.use("/metrics", metricsRouter);
    app.use("/api/v1/auth", authRouter);
    app.use("/api/v1/organizations", organizationRouter);
    app.use("/api/v1/invitations", invitationRouter);
    app.use("/api/v1/admin", adminRouter);
    app.use("/api/v1/search", searchRouter);
    app.use("/api/v1/chat", chatRouter);
    app.use("/api/v1/conversations", conversationRouter);
    app.use("/api/v1/analytics", analyticsRouter);
    app.use("/api/v1/audit-logs", auditLogRouter);
    

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}

export const app = createApp();