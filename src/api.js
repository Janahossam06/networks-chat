
const express = require("express");
const metrics = require("./metrics");

const {
    registerUser,
    loginUser,
    getUserById,
    getAllUsers
} = require("./auth/authService");

const {
    getConversation,
    getUserChats
} = require("./services/messageService");

const {
    createGroup,
    getUserGroups,
    getGroup,
    getGroupMessages,
    getGroupMembers,
    isGroupMember,
    addGroupMember,
    removeGroupMember
} = require("./services/groupService");

function createApi(store) {

    const router = express.Router();

    // Register a new user.
    router.post("/auth/register", async (req, res) => {

        try {

            const { username, email, password } = req.body || {};

            const result = await registerUser(
                username,
                email,
                password
            );

            if (!result.success) {

                const status = [
                    "USERNAME_TAKEN",
                    "EMAIL_TAKEN"
                ].includes(result.error) ? 409 : 400;

                return res.status(status).json(result);
            }

            return res.status(201).json(result);

        } catch (error) {

            console.error("Registration error:", error);

            return res.status(500).json({
                success: false,
                error: "INTERNAL_ERROR",
                message: "Registration failed"
            });
        }
    });

    // Log in an existing user.
    router.post("/auth/login", async (req, res) => {

        try {

            const {
                identifier,
                email,
                password
            } = req.body || {};

            const result = await loginUser(
                identifier || email,
                password
            );

            if (!result.success) {
                return res.status(401).json(result);
            }

            const token = store.issueToken(
    String(result.user.userId)
);

            return res.json({
                success: true,
                user: result.user,
                token: token
            });

        } catch (error) {

            console.error("Login error:", error);

            return res.status(500).json({
                success: false,
                error: "INTERNAL_ERROR",
                message: "Login failed"
            });
        }
    });

    // Protect endpoints that require authentication.
    function requireAuth(req, res, next) {

        try {

            const authorization =
                req.headers.authorization || "";

            if (!authorization.startsWith("Bearer ")) {
                return res.status(401).json({
                    success: false,
                    error: "AUTH_REQUIRED"
                });
            }

            const token = authorization.slice(7);

            const userId = store.verifyToken(token);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    error: "INVALID_TOKEN"
                });
            }

            req.userId = Number(userId);

            next();

        } catch (error) {

            console.error("Authentication error:", error);

            return res.status(500).json({
                success: false,
                error: "INTERNAL_ERROR"
            });
        }
    }

    // Record a client-reported delivery acknowledgment round-trip time (ms).
    router.post("/metrics/delivery-ack", requireAuth, (req, res) => {
        const { time } = req.body || {};
        if (typeof time !== "number" || !Number.isFinite(time) ||
            time < 0 || time > Number.MAX_SAFE_INTEGER) {
            return res.status(400).json({
                success: false,
                error: "INVALID_DELIVERY_ACK_TIME",
                message: "time must be a finite non-negative number in milliseconds"
            });
        }
        metrics.recordDeliveryAckTime(time);
        return res.json({ success: true });
    });

    // Retrieve the currently authenticated user.
    router.get("/auth/me", requireAuth, (req, res) => {

        const user = getUserById(req.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: "USER_NOT_FOUND"
            });
        }

        return res.json({
            success: true,
            user: user
        });
    });


// Retrieve registered users.
router.get("/users", requireAuth, (req, res) => {

    const users = getAllUsers()
        .filter(user => user.userId !== req.userId)
        .map(user => ({
            userId: user.userId,
            username: user.username
        }));

    return res.json({
        success: true,
        users: users
    });
});

// Retrieve the authenticated user's private chats.
router.get("/chats", requireAuth, (req, res) => {

    const chats = getUserChats(req.userId);

    return res.json({
        success: true,
        chats: chats
    });
});


// Retrieve full private conversation history.
router.get(
    "/chats/:userId/messages",
    requireAuth,
    (req, res) => {

        const otherUserId = Number(req.params.userId);

        if (
            !Number.isSafeInteger(otherUserId) ||
            otherUserId <= 0
        ) {
            return res.status(400).json({
                success: false,
                error: "INVALID_USER_ID",
                message: "Invalid user ID"
            });
        }

        if (!getUserById(otherUserId)) {
            return res.status(404).json({
                success: false,
                error: "USER_NOT_FOUND",
                message: "User does not exist"
            });
        }

        const messages = getConversation(
            req.userId,
            otherUserId
        );

        return res.json({
            success: true,
            messages: messages
        });
    }
);

// Retrieve all groups belonging to the logged-in user.
router.get("/groups", requireAuth, (req, res) => {

    const groups = getUserGroups(req.userId);

    return res.json({
        success: true,
        groups: groups
    });
});

// Create a new group.
router.post("/groups", requireAuth, (req, res) => {

    const { groupName, memberIds = [] } = req.body || {};

    const result = createGroup({
        creatorId: req.userId,
        groupName: groupName,
        memberIds: memberIds
    });

    if (!result.success) {

        const status =
            result.error === "USER_NOT_FOUND" ? 404 : 400;

        return res.status(status).json(result);
    }

    return res.status(201).json(result);
});


// Retrieve the complete message history of a group.
router.get(
    "/groups/:groupId/messages",
    requireAuth,
    (req, res) => {

        const groupId = Number(req.params.groupId);

        if (
            !Number.isSafeInteger(groupId) ||
            groupId <= 0
        ) {
            return res.status(400).json({
                success: false,
                error: "INVALID_GROUP_ID",
                message: "Invalid group ID"
            });
        }

        const result = getGroupMessages(
            req.userId,
            groupId
        );

        if (!result.success) {

            const status =
                result.error === "NOT_A_MEMBER" ? 403 :
                result.error === "GROUP_NOT_FOUND" ? 404 : 400;

            return res.status(status).json(result);
        }

        return res.json(result);
    }
);


// Retrieve the members of a group.
router.get(
    "/groups/:groupId/members",
    requireAuth,
    (req, res) => {

        const groupId = Number(req.params.groupId);

        if (
            !Number.isSafeInteger(groupId) ||
            groupId <= 0
        ) {
            return res.status(400).json({
                success: false,
                error: "INVALID_GROUP_ID",
                message: "Invalid group ID"
            });
        }

        if (!getGroup(groupId)) {
            return res.status(404).json({
                success: false,
                error: "GROUP_NOT_FOUND",
                message: "Group does not exist"
            });
        }

        if (!isGroupMember(groupId, req.userId)) {
            return res.status(403).json({
                success: false,
                error: "NOT_A_MEMBER",
                message: "You are not a member of this group"
            });
        }

        const members = getGroupMembers(groupId);

        return res.json({
            success: true,
            members: members
        });
    }
);

// Add a new member to a group.
router.post(
    "/groups/:groupId/members",
    requireAuth,
    (req, res) => {

        const groupId = Number(req.params.groupId);
        const userId = Number(req.body?.userId);

        if (
            !Number.isSafeInteger(groupId) ||
            groupId <= 0 ||
            !Number.isSafeInteger(userId) ||
            userId <= 0
        ) {
            return res.status(400).json({
                success: false,
                error: "INVALID_INPUT",
                message: "Invalid group or user ID"
            });
        }

        const result = addGroupMember({
            groupId: groupId,
            userId: userId,
            requestedBy: req.userId
        });

        if (!result.success) {

            const status =
                result.error === "NOT_A_MEMBER" ? 403 :
                result.error === "PERMISSION_DENIED" ? 403 :
                result.error === "GROUP_NOT_FOUND" ? 404 :
                result.error === "USER_NOT_FOUND" ? 404 :
                result.error === "ALREADY_MEMBER" ? 409 :
                400;

            return res.status(status).json(result);
        }

        return res.status(201).json(result);
    }
);

// Remove a member from a group.
router.delete(
    "/groups/:groupId/members/:userId",
    requireAuth,
    (req, res) => {

        const groupId = Number(req.params.groupId);
        const userId = Number(req.params.userId);

        if (
            !Number.isSafeInteger(groupId) ||
            groupId <= 0 ||
            !Number.isSafeInteger(userId) ||
            userId <= 0
        ) {
            return res.status(400).json({
                success: false,
                error: "INVALID_INPUT",
                message: "Invalid group or user ID"
            });
        }

        const result = removeGroupMember({
            groupId: groupId,
            userId: userId,
            requestedBy: req.userId
        });

        if (!result.success) {

            const status =
                result.error === "NOT_A_MEMBER" ? 403 :
                result.error === "PERMISSION_DENIED" ? 403 :
                result.error === "GROUP_NOT_FOUND" ? 404 :
                result.error === "USER_NOT_FOUND" ? 404 :
                result.error === "CREATOR_CANNOT_LEAVE" ? 403 :
                400;

            return res.status(status).json(result);
        }

        return res.json(result);
    }
);

    return router;
}

module.exports = createApi;
