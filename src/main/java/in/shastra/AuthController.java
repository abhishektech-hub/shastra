package in.shastra;

import java.util.Map;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final JdbcTemplate jdbcTemplate;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder(12);
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    public AuthController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostMapping("/register")
    public Map<String, Object> register(@RequestBody AuthRequest request,
                                        HttpServletRequest servletRequest) {
        String name = request.name() == null ? "" : request.name().trim();
        String email = request.email() == null ? "" : request.email().trim().toLowerCase();
        String password = request.password() == null ? "" : request.password();

        if (name.length() < 2 || name.length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please enter your name.");
        }
        if (!EMAIL_PATTERN.matcher(email).matches() || email.length() > 190) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please enter a valid email address.");
        }
        if (password.length() < 8 || password.length() > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be 8 to 72 characters.");
        }

        try {
            jdbcTemplate.update(
                    "INSERT INTO app_users (name, email, password_hash) VALUES (?, ?, ?)",
                    name, email, passwordEncoder.encode(password)
            );
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        Long userId = jdbcTemplate.queryForObject(
                "SELECT id FROM app_users WHERE email = ?", Long.class, email
        );
        HttpSession session = replaceSession(servletRequest);
        session.setAttribute("userId", userId);
        session.setAttribute("userName", name);
        session.setAttribute("userEmail", email);
        return Map.of("id", userId, "name", name, "email", email);
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody AuthRequest request,
                                     HttpServletRequest servletRequest,
                                     HttpServletResponse servletResponse) {
        String email = request.email() == null ? "" : request.email().trim().toLowerCase();
        String password = request.password() == null ? "" : request.password();

        var users = jdbcTemplate.query(
                "SELECT id, name, email, password_hash FROM app_users WHERE email = ?",
                (rs, rowNum) -> new UserRow(
                        rs.getLong("id"), rs.getString("name"),
                        rs.getString("email"), rs.getString("password_hash")
                ),
                email
        );

        if (users.isEmpty() || !passwordEncoder.matches(password, users.get(0).passwordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Incorrect email or password.");
        }

        UserRow user = users.get(0);
        HttpSession session = replaceSession(servletRequest);
        session.setAttribute("userId", user.id());
        session.setAttribute("userName", user.name());
        session.setAttribute("userEmail", user.email());
        if (Boolean.TRUE.equals(request.rememberMe())) {
            session.setMaxInactiveInterval(60 * 60 * 24 * 30);
            servletResponse.setHeader("Set-Cookie",
                    "JSESSIONID=" + session.getId()
                    + "; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax");
        }
        return Map.of("id", user.id(), "name", user.name(), "email", user.email());
    }

    @GetMapping("/me")
    public Map<String, Object> me(HttpSession session) {
        Long userId = currentUserId(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in.");
        }
        return Map.of(
                "id", userId,
                "name", session.getAttribute("userName"),
            "email", session.getAttribute("userEmail")
        );
    }

    @PostMapping("/logout")
    public Map<String, String> logout(HttpSession session) {
        session.invalidate();
        return Map.of("message", "Logged out successfully.");
    }

    static Long currentUserId(HttpSession session) {
        Object value = session.getAttribute("userId");
        return value instanceof Number ? ((Number) value).longValue() : null;
    }

    private HttpSession replaceSession(HttpServletRequest request) {
        HttpSession old = request.getSession(false);
        if (old != null) old.invalidate();
        return request.getSession(true);
    }

    public record AuthRequest(String name, String email, String password, Boolean rememberMe) {}
    private record UserRow(Long id, String name, String email, String passwordHash) {}
}
