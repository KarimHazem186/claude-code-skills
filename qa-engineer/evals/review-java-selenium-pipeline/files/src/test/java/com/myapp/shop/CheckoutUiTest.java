package com.myapp.shop;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;

class CheckoutUiTest {

    static final String BASE_URL = "https://shop.example.com";
    static WebDriver driver;

    @BeforeAll
    static void setUp() {
        System.setProperty("webdriver.chrome.driver", "C:/tools/chromedriver.exe");
        driver = new ChromeDriver();
        driver.manage().timeouts().implicitlyWait(Duration.ofSeconds(10));
    }

    @Test
    void login() throws InterruptedException {
        driver.get(BASE_URL + "/login");
        driver.findElement(By.xpath("/html/body/div[2]/form/input[1]")).sendKeys("qa@example.com");
        driver.findElement(By.xpath("/html/body/div[2]/form/input[2]")).sendKeys("Qa12345!");
        driver.findElement(By.xpath("/html/body/div[2]/form/button")).click();
        Thread.sleep(5000);
        assertTrue(driver.getCurrentUrl().contains("/account"));
    }

    @Test
    void checkout() throws InterruptedException {
        driver.get(BASE_URL + "/products/1");
        driver.findElement(By.xpath("/html/body/div[3]/div[2]/button")).click();
        Thread.sleep(3000);
        driver.get(BASE_URL + "/cart");
        driver.findElement(By.xpath("/html/body/div[3]/a[2]")).click();
        Thread.sleep(5000);
        assertTrue(driver.getPageSource().contains("Order placed"));
    }
}
