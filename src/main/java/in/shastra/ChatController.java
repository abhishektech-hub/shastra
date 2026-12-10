package in.shastra;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
@CrossOrigin
public class ChatController {
    private final AiService aiService;
    private final JdbcTemplate jdbcTemplate;

    public ChatController(AiService aiService, JdbcTemplate jdbcTemplate) {
        this.aiService = aiService;
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostMapping("/chat")
    public Map<String, String> chat(@RequestBody ChatRequest request, HttpSession session) {
        Long userId = requireUser(session);
        if (request.message() == null || request.message().isBlank()) {
            throw new IllegalArgumentException("Message cannot be empty.");
        }

        String conversationId = request.conversationId();
        if (conversationId == null || conversationId.isBlank()) {
            conversationId = UUID.randomUUID().toString();
            jdbcTemplate.update(
                    "INSERT INTO conversations (id, branch_id) VALUES (?, ?)",
                    conversationId,
                    request.branchId() == null || request.branchId().isBlank() ? "main" : request.branchId()
            );
            jdbcTemplate.update(
                    "INSERT INTO conversation_owners (conversation_id, user_id) VALUES (?, ?)",
                    conversationId, userId
            );
        } else if (!ownsConversation(conversationId, userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This conversation does not belong to your account.");
        }

        jdbcTemplate.update(
                "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'user', ?)",
                conversationId, request.message()
        );

        String answer = aiService.reply(request.message(), request.imageData(), request.imageMimeType());

        jdbcTemplate.update(
                "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
                conversationId, answer
        );

        return Map.of("answer", answer, "conversationId", conversationId);
    }

    @GetMapping("/conversations")
    public List<Map<String, Object>> conversations(HttpSession session) {
        Long userId = requireUser(session);
        return jdbcTemplate.queryForList(
                "SELECT c.id, " +
                "COALESCE((SELECT LEFT(m.content, 42) FROM chat_messages m " +
                "WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.id ASC LIMIT 1), " +
                "'New conversation') AS title, " +
                "UNIX_TIMESTAMP(COALESCE(MAX(m.created_at), c.created_at)) * 1000 AS updatedAt " +
                "FROM conversations c " +
                "JOIN conversation_owners o ON o.conversation_id = c.id " +
                "LEFT JOIN chat_messages m ON m.conversation_id = c.id " +
                "WHERE o.user_id = ? " +
                "GROUP BY c.id, c.created_at " +
                "ORDER BY MAX(m.created_at) DESC, c.created_at DESC",
                userId
        );
    }

    @GetMapping("/history/{conversationId}")
    public Map<String, Object> history(@PathVariable String conversationId, HttpSession session) {
        Long userId = requireUser(session);
        if (!ownsConversation(conversationId, userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found.");
        }
        List<Map<String, Object>> messages = jdbcTemplate.queryForList(
                "SELECT role, content, created_at FROM chat_messages " +
                "WHERE conversation_id = ? ORDER BY id ASC",
                conversationId
        );
        return Map.of("conversationId", conversationId, "messages", messages);
    }

    @PostMapping("/feedback")
    public Map<String, String> feedback(@RequestBody FeedbackRequest request, HttpSession session) {
        Long userId = requireUser(session);
        if (request.conversationId() != null && !request.conversationId().isBlank()
                && !ownsConversation(request.conversationId(), userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found.");
        }
        jdbcTemplate.update(
                "INSERT INTO feedback (conversation_id, rating, comment, question, answer) " +
                "VALUES (?, ?, ?, ?, ?)",
                request.conversationId() == null || request.conversationId().isBlank() ? null : request.conversationId(),
                request.rating(), request.comment(),
                request.question(), request.answer()
        );
        return Map.of("status", "received", "message", "Thanks for helping improve Shastra!");
    }

    private Long requireUser(HttpSession session) {
        Long userId = AuthController.currentUserId(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in.");
        }
        return userId;
    }

    private boolean ownsConversation(String conversationId, Long userId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM conversation_owners WHERE conversation_id = ? AND user_id = ?",
                Integer.class, conversationId, userId
        );
        return count != null && count > 0;
    }

    public record ChatRequest(String message, String branchId, String conversationId, String imageData, String imageMimeType) {}
    public record FeedbackRequest(
            String conversationId, String rating, String comment, String question, String answer
    ) {}
}
