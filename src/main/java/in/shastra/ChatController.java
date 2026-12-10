package in.shastra;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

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
    public Map<String, String> chat(@RequestBody ChatRequest request) {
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
        } else {
            Integer exists = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM conversations WHERE id = ?", Integer.class, conversationId
            );
            if (exists == null || exists == 0) {
                jdbcTemplate.update(
                        "INSERT INTO conversations (id, branch_id) VALUES (?, ?)",
                        conversationId,
                        request.branchId() == null || request.branchId().isBlank() ? "main" : request.branchId()
                );
            }
        }

        jdbcTemplate.update(
                "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'user', ?)",
                conversationId, request.message()
        );

        String answer = aiService.reply(request.message());

        jdbcTemplate.update(
                "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
                conversationId, answer
        );

        return Map.of("answer", answer, "conversationId", conversationId);
    }

    @GetMapping("/history/{conversationId}")
    public Map<String, Object> history(@PathVariable String conversationId) {
        List<Map<String, Object>> messages = jdbcTemplate.queryForList(
                "SELECT role, content, created_at FROM chat_messages " +
                "WHERE conversation_id = ? ORDER BY id ASC",
                conversationId
        );
        return Map.of("conversationId", conversationId, "messages", messages);
    }

    @PostMapping("/feedback")
    public Map<String, String> feedback(@RequestBody FeedbackRequest request) {
        jdbcTemplate.update(
                "INSERT INTO feedback (conversation_id, rating, comment, question, answer) " +
                "VALUES (?, ?, ?, ?, ?)",
                request.conversationId(), request.rating(), request.comment(),
                request.question(), request.answer()
        );
        return Map.of("status", "received", "message", "Thanks for helping improve Shastra!");
    }

    public record ChatRequest(String message, String branchId, String conversationId) {}
    public record FeedbackRequest(
            String conversationId, String rating, String comment, String question, String answer
    ) {}
}
